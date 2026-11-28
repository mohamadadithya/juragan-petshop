import type { RejectionReason } from '../commands';
import { config } from '../config';
import { services } from '../content/services';
import { itemAt } from '../core/array';
import { dayOf, isClosed } from '../core/time';
import type { Candidate, Employee, GameState, Job, JobKind, StaffRole } from '../core/types';
import { shelfAccess } from '../world/layout';
import { findPath } from '../world/pathfinding';
import { drawCandidates, employeesOf, isEmployee, payWage } from './people';
import { currentTile, standingAt, walk, walkTo } from './walking';

// Staff and the job system (PLAN section 7): the sim creates jobs, gives each to the nearest
// idle employee with the right role, and employees walk, work and rest as small state machines.

const ROLE_FOR_JOB: Record<JobKind, StaffRole> = {
  RESTOCK: 'stocker',
  SERVE_CHECKOUT: 'cashier',
  GROOM: 'groomer',
};

/** The grooming customer whose pet waits on this table to be groomed, if any. */
const petWaitingAt = (state: GameState, table: number) =>
  state.groomingCustomers.find(
    (customer) => customer.table === table && customer.petOnTable && !customer.groomed,
  );
/** The owner always serves at the first register. */
const OWNER_REGISTER = 0;

const jobOf = (state: GameState, employee: Employee): Job | undefined =>
  state.jobs.find((job) => job.id === employee.jobId);

const hasJob = (state: GameState, kind: JobKind, target: number) =>
  state.jobs.some((job) => job.kind === kind && job.target === target);

/** Customers wait or pay, or a register still has service booked (aggregate mode). */
function hasLine(state: GameState): boolean {
  return (
    state.customers.some(
      (customer) => customer.state === 'QUEUING' || customer.state === 'PAYING',
    ) || state.checkoutFreeAtTick.some((freeAt) => freeAt > state.tick)
  );
}

/** Someone serves at this register right now. */
export function isRegisterManned(state: GameState, register: number): boolean {
  if (register === OWNER_REGISTER) return true;
  return employeesOf(state).some((employee) => {
    const job = jobOf(state, employee);
    return (
      employee.state === 'WORKING' && job?.kind === 'SERVE_CHECKOUT' && job.target === register
    );
  });
}

/** A customer pays here now: the cashier may not walk away. */
function isRegisterServing(state: GameState, register: number): boolean {
  return (
    (state.checkoutFreeAtTick[register] ?? 0) > state.tick ||
    state.customers.some(
      (customer) => customer.state === 'PAYING' && customer.register === register,
    )
  );
}

function needsRestock(state: GameState, productIndex: number): boolean {
  const stock = itemAt(state.inventory, productIndex);
  return stock.warehouse > 0 && stock.shelf < config.shelfCapacity * config.staff.restockBelowShare;
}

function isStillNeeded(state: GameState, job: Job): boolean {
  if (job.kind === 'RESTOCK') return needsRestock(state, job.target);
  if (job.kind === 'GROOM') return petWaitingAt(state, job.target) !== undefined;
  return hasLine(state);
}

function addJob(state: GameState, kind: JobKind, target: number): void {
  state.jobs.push({
    id: state.nextJobId++,
    kind,
    target,
    createdAtTick: state.tick,
    assignee: null,
  });
}

/** PLAN section 7: RESTOCK when a shelf is below 30% and the warehouse has stock, SERVE_CHECKOUT
 *  for each extra register while there is a line. Waiting jobs no longer needed are dropped. */
function createJobs(state: GameState): void {
  state.jobs = state.jobs.filter((job) => job.assignee !== null || isStillNeeded(state, job));
  state.inventory.forEach((_, productIndex) => {
    if (needsRestock(state, productIndex) && !hasJob(state, 'RESTOCK', productIndex)) {
      addJob(state, 'RESTOCK', productIndex);
    }
  });
  state.layout.groomingTables.forEach((_, table) => {
    if (petWaitingAt(state, table) && !hasJob(state, 'GROOM', table)) addJob(state, 'GROOM', table);
  });
  if (!hasLine(state)) return;
  state.layout.registers.forEach((_, register) => {
    if (register === OWNER_REGISTER || hasJob(state, 'SERVE_CHECKOUT', register)) return;
    addJob(state, 'SERVE_CHECKOUT', register);
  });
}

/** Where an employee walks to start the job. */
function jobStart(state: GameState, job: Job): number {
  if (job.kind === 'RESTOCK') return state.layout.warehouse;
  if (job.kind === 'GROOM') return itemAt(state.layout.groomingTables, job.target).access;
  return itemAt(state.layout.registers, job.target).cashier;
}

/** Base priority plus aging, so no job waits forever behind newer ones. */
const priorityOf = (state: GameState, job: Job) =>
  config.staff.jobPriority[job.kind] + (state.tick - job.createdAtTick) * config.staff.agingPerTick;

function nearestIdle(state: GameState, job: Job): Employee | null {
  const target = jobStart(state, job);
  let nearest: { employee: Employee; distance: number } | null = null;
  for (const employee of employeesOf(state)) {
    if (employee.role !== ROLE_FOR_JOB[job.kind] || employee.state !== 'IDLE') continue;
    const path = findPath(state.layout, currentTile(employee), target);
    if (!path || (nearest && path.length >= nearest.distance)) continue;
    nearest = { employee, distance: path.length };
  }
  return nearest?.employee ?? null;
}

/** Each waiting job, highest priority first, goes to the nearest idle employee of its role. */
function assignJobs(state: GameState): void {
  const waiting = state.jobs
    .filter((job) => job.assignee === null)
    .sort(
      (a, b) =>
        priorityOf(state, b) - priorityOf(state, a) ||
        a.createdAtTick - b.createdAtTick ||
        a.id - b.id,
    );
  for (const job of waiting) {
    const employee = nearestIdle(state, job);
    if (!employee) continue;
    job.assignee = employee.id;
    employee.jobId = job.id;
    employee.state = 'MOVING';
    walkTo(state.layout, employee, jobStart(state, job));
  }
}

function finishJob(state: GameState, employee: Employee): void {
  state.jobs = state.jobs.filter((job) => job.id !== employee.jobId);
  employee.jobId = null;
  employee.state = 'IDLE';
  employee.timer = 0;
}

/** Leaves the job to someone else; carried units go back to the warehouse. */
function dropJob(state: GameState, employee: Employee): void {
  const job = jobOf(state, employee);
  if (job) {
    job.assignee = null;
    if (job.kind === 'RESTOCK') itemAt(state.inventory, job.target).warehouse += employee.carrying;
    if (job.kind === 'GROOM') stopGrooming(state, job.target);
  }
  employee.carrying = 0;
  employee.jobId = null;
  employee.timer = 0;
}

function goOnBreak(state: GameState, employee: Employee): void {
  const spots = state.layout.breakSpots;
  // Spread over the spots by id; people may share a tile (PLAN section 7).
  const spot =
    spots[Math.abs(employee.agentId) % Math.max(1, spots.length)] ?? currentTile(employee);
  employee.state = 'BREAK';
  walkTo(state.layout, employee, spot);
}

function arrive(state: GameState, employee: Employee): void {
  const job = jobOf(state, employee);
  if (!job) {
    employee.state = 'IDLE';
    return;
  }
  employee.state = 'WORKING';
  if (job.kind === 'RESTOCK') {
    employee.timer = employee.carrying === 0 ? config.staff.pickMinutes : config.staff.stockMinutes;
  }
  if (job.kind === 'GROOM') startGrooming(state, employee, job.target);
}

/** The groomer starts: the owner now waits it out instead of leaving angry. */
function startGrooming(state: GameState, employee: Employee, table: number): void {
  const customer = petWaitingAt(state, table);
  if (!customer) {
    finishJob(state, employee);
    return;
  }
  customer.groomingStarted = true;
  employee.timer = itemAt(services, customer.service).minutes;
}

/** The groomer left the table unfinished: the owner waits for the next one, with fresh patience. */
function stopGrooming(state: GameState, table: number): void {
  const customer = petWaitingAt(state, table);
  if (!customer?.groomingStarted) return;
  customer.groomingStarted = false;
  customer.waitingSinceTick = state.tick;
}

function groom(state: GameState, employee: Employee, table: number): void {
  employee.timer -= 1;
  if (employee.timer > 0) return;
  const customer = petWaitingAt(state, table);
  if (customer) customer.groomed = true;
  finishJob(state, employee);
}

function serveCheckout(state: GameState, employee: Employee, register: number): void {
  if (isRegisterServing(state, register)) return;
  if (employee.energy < config.staff.energy.breakBelow) {
    dropJob(state, employee);
    goOnBreak(state, employee);
    return;
  }
  if (!hasLine(state)) finishJob(state, employee);
}

/** Picks up in the warehouse, then fills the shelf; what does not fit goes back. */
function restock(state: GameState, employee: Employee, productIndex: number): void {
  employee.timer -= 1;
  if (employee.timer > 0) return;
  const stock = itemAt(state.inventory, productIndex);
  const room = Math.max(0, config.shelfCapacity - stock.shelf);
  if (employee.carrying === 0) {
    const units = Math.min(stock.warehouse, room);
    stock.warehouse -= units;
    employee.carrying = units;
    if (units === 0) {
      finishJob(state, employee);
      return;
    }
    employee.state = 'MOVING';
    walkTo(state.layout, employee, shelfAccess(state.layout, stock.productId));
    return;
  }
  const placed = Math.min(employee.carrying, room);
  stock.shelf += placed;
  stock.warehouse += employee.carrying - placed;
  employee.carrying = 0;
  finishJob(state, employee);
}

function work(state: GameState, employee: Employee): void {
  const job = jobOf(state, employee);
  if (!job) {
    employee.state = 'IDLE';
    return;
  }
  if (job.kind === 'SERVE_CHECKOUT') serveCheckout(state, employee, job.target);
  else if (job.kind === 'GROOM') groom(state, employee, job.target);
  else restock(state, employee, job.target);
}

/** Where an idle employee waits: stockers in the warehouse, each cashier at a desk of their own
 *  (the desks after the owner's, in hiring order). */
function postOf(state: GameState, employee: Employee): number {
  if (employee.role === 'stocker') return state.layout.warehouse;
  const posts =
    employee.role === 'groomer'
      ? state.layout.groomingTables.map((table) => table.access)
      : state.layout.registers.slice(OWNER_REGISTER + 1).map((register) => register.cashier);
  const colleagues = employeesOf(state).filter((item) => item.role === employee.role);
  return posts[colleagues.indexOf(employee) % Math.max(1, posts.length)] ?? currentTile(employee);
}

function returnToPost(state: GameState, employee: Employee): void {
  const post = postOf(state, employee);
  if (employee.path.at(-1) !== post) walkTo(state.layout, employee, post);
  walk(state.layout, employee, employee.walkTilesPerTick);
}

function rest(state: GameState, employee: Employee): void {
  if (!walk(state.layout, employee, employee.walkTilesPerTick)) return;
  const { energy } = config.staff;
  employee.energy = Math.min(energy.full, employee.energy + energy.recoverPerBreakTick);
  if (employee.energy >= energy.backAt) employee.state = 'IDLE';
}

/** One tick for every employee, then new jobs and their assignment. */
export function updateStaff(state: GameState): void {
  const { energy } = config.staff;
  for (const employee of employeesOf(state)) {
    if (employee.jobId !== null) {
      employee.energy = Math.max(0, employee.energy - energy.drainPerJobTick);
    }
    switch (employee.state) {
      case 'IDLE':
        if (employee.energy < energy.breakBelow) goOnBreak(state, employee);
        else returnToPost(state, employee);
        break;
      case 'BREAK':
        rest(state, employee);
        break;
      case 'MOVING':
        if (walk(state.layout, employee, employee.walkTilesPerTick)) arrive(state, employee);
        break;
      case 'WORKING':
        work(state, employee);
        break;
    }
  }
  createJobs(state);
  assignJobs(state);
}

/** Overnight: everyone stops where they are with full energy, and all jobs end. */
export function resetStaffForNight(state: GameState): void {
  for (const employee of employeesOf(state)) {
    dropJob(state, employee);
    Object.assign(employee, standingAt(currentTile(employee), employee.facing), {
      state: 'IDLE',
      energy: config.staff.energy.full,
    });
  }
  state.jobs = [];
}

/** One groomer per grooming table: an extra one would never get work. */
function freeGroomingTables(state: GameState): number {
  const groomers = employeesOf(state).filter((employee) => employee.role === 'groomer').length;
  return Math.max(0, state.layout.groomingTables.length - groomers);
}

/** Register desks a hired cashier can take: one per register, minus the owner's. */
export function freeCashierDesks(state: GameState): number {
  const cashiers = employeesOf(state).filter((employee) => employee.role === 'cashier').length;
  return Math.max(0, state.layout.registers.length - 1 - cashiers);
}

/** Why this candidate cannot be hired now, or null when they can. */
export function hireRejection(state: GameState, candidate: Candidate): RejectionReason | null {
  if (employeesOf(state).length >= config.staff.maxStaff) return 'STAFF_FULL';
  if (candidate.role === 'cashier' && freeCashierDesks(state) === 0) return 'NO_FREE_REGISTER';
  if (candidate.role === 'groomer' && freeGroomingTables(state) === 0) return 'NO_FREE_TABLE';
  return null;
}

/**
 * For dev measurements and the bench only: a candidate that can be hired now, drawing a fresh
 * hiring list when none on the current one can be. Not a command, so never used in play.
 */
export function hireableCandidateForTools(state: GameState): Candidate | null {
  const hireable = () => state.candidates.find((item) => hireRejection(state, item) === null);
  const found = hireable();
  if (found) return found;
  drawCandidates(state);
  return hireable() ?? null;
}

export function hireStaff(state: GameState, candidateId: string): RejectionReason | null {
  const candidate = state.candidates.find((item) => item.id === candidateId);
  if (!candidate) return 'UNKNOWN_CANDIDATE';
  const rejection = hireRejection(state, candidate);
  if (rejection) return rejection;
  state.candidates = state.candidates.filter((item) => item !== candidate);
  state.people.push({
    ...candidate,
    ...standingAt(state.layout.breakSpots[0] ?? state.layout.door, 'down'),
    hiredOnDay: dayOf(state.tick),
    // A fresh number, so render ids stay unique even across people who left.
    agentId: -state.nextPersonNumber++,
    state: 'IDLE',
    energy: config.staff.energy.full,
    jobId: null,
    carrying: 0,
    timer: 0,
  });
  return null;
}

/** Fired while the shop is open: that day's wage is paid at once (no free day of work). */
export function fireStaff(state: GameState, personId: string): RejectionReason | null {
  const person = state.people.find((item) => item.id === personId);
  if (!person) return 'UNKNOWN_PERSON';
  if (!isEmployee(person)) return 'CANNOT_FIRE_OWNER';
  if (!isClosed(state.tick)) payWage(state, person, state.tick);
  dropJob(state, person);
  state.people = state.people.filter((item) => item !== person);
  return null;
}
