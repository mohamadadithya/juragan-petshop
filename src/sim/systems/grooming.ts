import { config } from '../config';
import { services } from '../content/services';
import { itemAt } from '../core/array';
import { floatInRange, intInRange, nextFloat, poisson, weightedIndex } from '../core/rng';
import { dayOf, TICKS_PER_DAY, TICKS_PER_HOUR } from '../core/time';
import type { GameState, GroomingCustomer, PetKind, SimEvent } from '../core/types';
import { addSatisfaction, bookSale, buyChance, demandFactor, scoreLeftAngry } from './customers';
import { employeesOf } from './people';
import { isStageOpen } from './progression';
import { neighbours, TILE } from '../world/layout';
import { findPath } from '../world/pathfinding';
import { currentTile, hasArrived, standingAt, walk, walkTo } from './walking';

// Grooming (PLAN section 6, Phase 5): customers bring a pet, hand it over at a free table, wait
// on the bench and pay at the table when a groomer is done; nobody grooms the pet in time, they
// leave angry. The aggregate model resolves a visit at once with the same rules.

export interface GroomingProfile {
  service: number;
  pet: PetKind;
  patience: number;
}

const walkCustomer = (state: GameState, customer: GroomingCustomer) =>
  walk(state.layout, customer, config.customers.walkTilesPerTick);

/** A table no pet or customer has claimed and the aggregate model has not booked; -1 when all
 *  are taken. */
function freeTable(state: GameState): number {
  // shortcut: an aggregate booking blocks its table but not a groomer, so after the tab is shown
  // again an idle groomer may work another table meanwhile; track groomer bookings if it matters.
  return state.layout.groomingTables.findIndex(
    (_, table) =>
      (state.tableFreeAtTick[table] ?? 0) <= state.tick &&
      !state.groomingCustomers.some((customer) => customer.table === table),
  );
}

/** Where waiting customers go, best first: the benches, then the room's floor nearest to them.
 *  The groomers' work tiles stay free. */
function waitingPlaces(state: GameState): number[] {
  const { layout } = state;
  const workTiles = new Set(layout.groomingTables.map((table) => table.access));
  // Breadth-first over the room floor (staff floor), so nearer tiles come first. Work tiles are
  // passed through (the benches sit behind one) but never offered.
  const reached = [...layout.groomingWaitSpots];
  for (let index = 0; index < reached.length; index++) {
    for (const tile of neighbours(layout, itemAt(reached, index))) {
      if (layout.tiles[tile] === TILE.STAFF_FLOOR && !reached.includes(tile)) reached.push(tile);
    }
  }
  return reached.filter((tile) => !workTiles.has(tile));
}

/** A waiting place nobody else is at or heading to; a shared one only when all are taken. */
function waitSpot(state: GameState, customer: GroomingCustomer): number {
  const taken = new Set(
    state.groomingCustomers
      .filter((other) => other !== customer && !isLeaving(other))
      .map((other) => other.path.at(-1)),
  );
  const places = waitingPlaces(state);
  return places.find((tile) => !taken.has(tile)) ?? places[0] ?? state.layout.door;
}

export function spawnGroomingCustomer(
  state: GameState,
  profile: GroomingProfile,
): GroomingCustomer {
  const customer: GroomingCustomer = {
    ...profile,
    ...standingAt(state.layout.door, 'up'),
    id: state.nextCustomerId++,
    state: 'ARRIVING',
    table: -1,
    petOnTable: false,
    groomingStarted: false,
    groomed: false,
    waitingSinceTick: -1,
  };
  state.groomingCustomers.push(customer);
  state.today.groomingArrived += 1;
  claimTableOrWait(state, customer);
  return customer;
}

function claimTableOrWait(state: GameState, customer: GroomingCustomer): void {
  const table = freeTable(state);
  if (table >= 0) {
    customer.table = table;
    walkTo(state.layout, customer, itemAt(state.layout.groomingTables, table).access);
  } else {
    walkTo(state.layout, customer, waitSpot(state, customer));
  }
}

function leave(state: GameState, customer: GroomingCustomer, angry: boolean): void {
  customer.state = angry ? 'LEAVING_ANGRY' : 'LEAVING';
  customer.table = -1;
  customer.petOnTable = false;
  walkTo(state.layout, customer, state.layout.door);
}

function countLeftAngry(state: GameState, customerId: number, events: SimEvent[]): void {
  state.today.groomingLeftAngry += 1;
  scoreLeftAngry(state, customerId, events);
}

function leaveAngry(state: GameState, customer: GroomingCustomer, events: SimEvent[]): void {
  countLeftAngry(state, customer.id, events);
  leave(state, customer, true);
}

function pay(state: GameState, customerId: number, service: number, events: SimEvent[]): void {
  bookSale(state, customerId, itemAt(state.servicePrices, service), 0, events);
  state.today.groomed += 1;
  addSatisfaction(state, config.satisfaction.bought);
}

function arrive(state: GameState, customer: GroomingCustomer): void {
  if (!walkCustomer(state, customer)) return;
  if (customer.waitingSinceTick < 0) customer.waitingSinceTick = state.tick;
  if (customer.table >= 0) {
    customer.petOnTable = true;
    customer.state = 'WAITING';
    walkTo(state.layout, customer, waitSpot(state, customer));
    return;
  }
  customer.state = 'WAITING';
}

function wait(state: GameState, customer: GroomingCustomer, events: SimEvent[]): void {
  walkCustomer(state, customer);
  if (customer.groomed) {
    customer.state = 'COLLECTING';
    walkTo(state.layout, customer, itemAt(state.layout.groomingTables, customer.table).access);
    return;
  }
  if (customer.groomingStarted) return;
  if (state.tick - customer.waitingSinceTick > customer.patience) {
    leaveAngry(state, customer, events);
    return;
  }
  if (customer.table < 0 && freeTable(state) >= 0) {
    customer.state = 'ARRIVING';
    claimTableOrWait(state, customer);
  }
}

const isLeaving = (customer: GroomingCustomer) =>
  customer.state === 'LEAVING' || customer.state === 'LEAVING_ANGRY';

/** One tick for every grooming customer; those who walked out of the door are removed. */
export function updateGrooming(state: GameState, events: SimEvent[]): void {
  for (const customer of state.groomingCustomers) {
    switch (customer.state) {
      case 'ARRIVING':
        arrive(state, customer);
        break;
      case 'WAITING':
        wait(state, customer, events);
        break;
      case 'COLLECTING':
        if (!walkCustomer(state, customer)) break;
        pay(state, customer.id, customer.service, events);
        leave(state, customer, false);
        break;
      default:
        walkCustomer(state, customer);
    }
  }
  state.groomingCustomers = state.groomingCustomers.filter(
    (customer) => !isLeaving(customer) || !hasArrived(customer),
  );
}

/** Groomers who are not on a break, each able to work one table. */
function groomersOnDuty(state: GameState): number {
  return employeesOf(state).filter(
    (employee) => employee.role === 'groomer' && employee.state !== 'BREAK',
  ).length;
}

/** The aggregate model: the visit is decided now, with tables as a queue in time. `patience` is
 *  what is left of it. */
function settleInstantly(
  state: GameState,
  customerId: number,
  profile: GroomingProfile,
  events: SimEvent[],
): void {
  const closing = dayOf(state.tick) * TICKS_PER_DAY;
  const slot = earliestSlot(state);
  const start = slot?.start ?? Infinity;
  if (start - state.tick > profile.patience) {
    // Like agents: angry only if their patience runs out before closing sends them home.
    if (state.tick + profile.patience < closing) countLeftAngry(state, customerId, events);
    return;
  }
  // Like agents at closing: a grooming that has not started by then does not happen.
  if (!slot || start >= closing) return;
  state.tableFreeAtTick[slot.table] = slot.start + itemAt(services, profile.service).minutes;
  pay(state, customerId, profile.service, events);
}

/** The earliest tick from now when a table is free and a groomer is too: fewer tables are still
 *  busy than there are groomers on duty. Null without groomers or tables. */
function earliestSlot(state: GameState): { start: number; table: number } | null {
  const groomers = groomersOnDuty(state);
  const freeAt = state.tableFreeAtTick.map((tick) => Math.max(tick, state.tick));
  for (const start of [...freeAt].sort((a, b) => a - b)) {
    const busy = freeAt.filter((tick) => tick > start).length;
    const table = freeAt.findIndex((tick) => tick <= start);
    if (busy < groomers && table >= 0) return { start, table };
  }
  return null;
}

/** Grooming customers arriving this tick (Poisson), once grooming is open. Those who find the
 *  price too high do not come in. */
export function simulateGroomingArrivals(state: GameState, events: SimEvent[]): void {
  if (!isStageOpen(state, 'grooming')) return;
  // Its own stream, so grooming never shifts the shop's customer arrivals.
  const rng = state.rng.grooming;
  const rate = config.grooming.baseRatePerHour * demandFactor(state);
  const arrivals = poisson(rng, rate / TICKS_PER_HOUR);
  for (let i = 0; i < arrivals; i++) {
    const service = weightedIndex(
      rng,
      services.map((item) => item.demandWeight),
    );
    const sensitivity = floatInRange(rng, config.customers.priceSensitivity);
    const profile: GroomingProfile = {
      service,
      pet: nextFloat(rng) < config.grooming.catShare ? 'cat' : 'dog',
      patience: intInRange(rng, config.grooming.patienceMinutes),
    };
    const chance = buyChance(
      itemAt(state.servicePrices, service),
      itemAt(services, service).referencePrice,
      sensitivity,
    );
    if (nextFloat(rng) >= chance) {
      state.today.groomingArrived += 1;
      addSatisfaction(state, config.satisfaction.tooExpensive);
      continue;
    }
    if (state.customerMode === 'agents') {
      spawnGroomingCustomer(state, profile);
      continue;
    }
    state.today.groomingArrived += 1;
    settleInstantly(state, state.nextCustomerId++, profile, events);
  }
}

function minutesToWalk(state: GameState, customer: GroomingCustomer, to: number): number {
  const path = findPath(state.layout, currentTile(customer), to) ?? [];
  return Math.ceil(path.length / config.customers.walkTilesPerTick);
}

/** Minutes the groomer at `table` still needs; 0 when nobody works there. */
function minutesLeftAt(state: GameState, table: number): number {
  const job = state.jobs.find((item) => item.kind === 'GROOM' && item.target === table);
  const groomer = employeesOf(state).find((employee) => employee.jobId === job?.id);
  return groomer?.timer ?? 0;
}

const hasBeenServed = (customer: GroomingCustomer) => customer.groomingStarted || customer.groomed;

/** Closing time: pets already being groomed are finished and paid for; the others go home with
 *  their owner, unscored like shop customers who were not served. */
export function settleGroomingAtClosing(state: GameState, events: SimEvent[]): void {
  for (const customer of state.groomingCustomers) {
    if (!isLeaving(customer) && hasBeenServed(customer)) {
      pay(state, customer.id, customer.service, events);
    }
  }
  state.groomingCustomers = [];
}

/**
 * Switching to the aggregate model: groomings already running finish as agents (their groomer
 * keeps working, and the owner pays at the table), and their tables count as busy until then.
 * Customers still waiting are settled by the aggregate rules.
 */
export function settleWaitingGrooming(state: GameState, events: SimEvent[]): void {
  const waiting = state.groomingCustomers.filter(
    (customer) => !isLeaving(customer) && !hasBeenServed(customer),
  );
  state.groomingCustomers = state.groomingCustomers.filter(
    (customer) => !waiting.includes(customer),
  );
  for (const customer of state.groomingCustomers) {
    if (isLeaving(customer) || customer.table < 0) continue;
    // A groomed pet stays on its table until the owner has walked over and paid.
    const busyFor = customer.groomed
      ? minutesToWalk(state, customer, itemAt(state.layout.groomingTables, customer.table).access)
      : minutesLeftAt(state, customer.table);
    state.tableFreeAtTick[customer.table] = Math.max(
      itemAt(state.tableFreeAtTick, customer.table),
      state.tick + busyFor,
    );
  }
  for (const customer of waiting) {
    const waited = customer.waitingSinceTick < 0 ? 0 : state.tick - customer.waitingSinceTick;
    const patience = Math.max(0, customer.patience - waited);
    settleInstantly(state, customer.id, { ...customer, patience }, events);
  }
}
