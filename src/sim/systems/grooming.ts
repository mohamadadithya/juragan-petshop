import { config } from '../config';
import { services } from '../content/services';
import { itemAt } from '../core/array';
import { floatInRange, intInRange, nextFloat, poisson, weightedIndex } from '../core/rng';
import { TICKS_PER_HOUR } from '../core/time';
import type { GameState, GroomingCustomer, PetKind, SimEvent } from '../core/types';
import { addSatisfaction, bookSale, buyChance, demandFactor, scoreLeftAngry } from './customers';
import { employeesOf } from './people';
import { isStageOpen } from './progression';
import { hasArrived, standingAt, walk, walkTo } from './walking';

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

/** A table no pet or customer has claimed; -1 when all are taken. */
function freeTable(state: GameState): number {
  return state.layout.groomingTables.findIndex(
    (_, table) => !state.groomingCustomers.some((customer) => customer.table === table),
  );
}

function waitSpot(state: GameState, customer: GroomingCustomer): number {
  const spots = state.layout.groomingWaitSpots;
  return spots[customer.id % Math.max(1, spots.length)] ?? state.layout.door;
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
    (customer) =>
      !(customer.state === 'LEAVING' || customer.state === 'LEAVING_ANGRY') ||
      !hasArrived(customer),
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
  const usable = Math.min(groomersOnDuty(state), state.tableFreeAtTick.length);
  let table = -1;
  for (let index = 0; index < usable; index++) {
    if (table < 0 || itemAt(state.tableFreeAtTick, index) < itemAt(state.tableFreeAtTick, table)) {
      table = index;
    }
  }
  const start = table < 0 ? Infinity : Math.max(state.tick, itemAt(state.tableFreeAtTick, table));
  if (start - state.tick > profile.patience) {
    countLeftAngry(state, customerId, events);
    return;
  }
  state.tableFreeAtTick[table] = start + itemAt(services, profile.service).minutes;
  pay(state, customerId, profile.service, events);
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

/** Minutes the groomer at `table` still needs; 0 when nobody works there. */
function minutesLeftAt(state: GameState, table: number): number {
  const job = state.jobs.find((item) => item.kind === 'GROOM' && item.target === table);
  const groomer = employeesOf(state).find((employee) => employee.jobId === job?.id);
  return groomer?.timer ?? 0;
}

/**
 * Closing time: pets already being groomed are finished and paid for; the others go home with
 * their owner, unscored like shop customers who were not served.
 * Switching to the aggregate model (`closing` false): running groomings are paid and keep their
 * table busy until they end; waiting customers are settled by the aggregate rules.
 */
export function settleAllGrooming(state: GameState, events: SimEvent[], closing: boolean): void {
  for (const customer of state.groomingCustomers) {
    if (customer.state === 'LEAVING' || customer.state === 'LEAVING_ANGRY') continue;
    if (customer.groomingStarted || customer.groomed) {
      pay(state, customer.id, customer.service, events);
      if (!closing && customer.table >= 0) {
        const busyUntil = state.tick + minutesLeftAt(state, customer.table);
        const freeAt = itemAt(state.tableFreeAtTick, customer.table);
        state.tableFreeAtTick[customer.table] = Math.max(freeAt, busyUntil);
      }
      continue;
    }
    if (closing) continue;
    const waited = customer.waitingSinceTick < 0 ? 0 : state.tick - customer.waitingSinceTick;
    const patience = Math.max(0, customer.patience - waited);
    settleInstantly(state, customer.id, { ...customer, patience }, events);
  }
  state.groomingCustomers = [];
}
