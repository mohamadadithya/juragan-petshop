import { describe, expect, it } from 'vitest';
import { applyCommands, createUiSnapshot, step, type GameState, type SimEvent } from '@/sim';
import { config } from '@/sim/config';
import { services } from '@/sim/content/services';
import { stages } from '@/sim/content/stages';
import { TICKS_PER_DAY } from '@/sim/core/time';
import {
  simulateGroomingArrivals,
  spawnGroomingCustomer,
  updateGrooming,
} from '@/sim/systems/grooming';
import { employeesOf } from '@/sim/systems/people';
import { updateStaff } from '@/sim/systems/staff';
import { currentTile, hasArrived } from '@/sim/systems/walking';
import { isFullyConnected, isWalkable, tileIndex } from '@/sim/world/layout';
import { newGame } from './helpers';

const stageIndex = (id: string) => stages.findIndex((stage) => stage.id === id);

/** Opens the stages up to `id`, adding the renovation money to the capital (invariant 2). */
function openUpTo(state: GameState, id: string): SimEvent[] {
  const events: SimEvent[] = [];
  for (let next = state.stage + 1; next <= stageIndex(id); next++) {
    const stage = stages[next];
    if (!stage) throw new Error(`No stage ${next}`);
    state.cumulativeRevenue = Math.max(state.cumulativeRevenue, stage.requires.cumulativeRevenue);
    state.reputation = Math.max(state.reputation, stage.requires.reputation + 5);
    state.money += stage.renovationCost;
    state.startingCapital += stage.renovationCost;
    events.push(...applyCommands(state, [{ type: 'BUY_UPGRADE' }]));
  }
  return events;
}

function hireGroomer(state: GameState) {
  const candidate = state.candidates.find((item) => item.role === 'groomer');
  if (!candidate) throw new Error('No groomer candidate');
  expect(applyCommands(state, [{ type: 'HIRE_STAFF', candidateId: candidate.id }])).toEqual([]);
  const groomer = employeesOf(state).find((item) => item.id === candidate.id);
  if (!groomer) throw new Error('Groomer missing');
  // Fast and rested, so tests do not depend on the drawn speed.
  groomer.walkTilesPerTick = config.staff.walkTilesPerTick.max;
  return groomer;
}

/** Moves grooming customers and staff one tick, without random arrivals or closing. */
function tickGrooming(state: GameState): SimEvent[] {
  const events: SimEvent[] = [];
  updateGrooming(state, events);
  updateStaff(state);
  state.tick += 1;
  return events;
}

/** Runs until every grooming customer is gone. */
function runVisit(state: GameState, maxTicks = 300): SimEvent[] {
  const events: SimEvent[] = [];
  for (let tick = 0; tick < maxTicks && state.groomingCustomers.length > 0; tick++) {
    events.push(...tickGrooming(state));
  }
  return events;
}

describe('grooming stage', () => {
  it('adds a grooming room with two tables and keeps moved shelves', () => {
    const state = newGame();
    openUpTo(state, 'shop');
    applyCommands(state, [
      { type: 'PLACE_FURNITURE', productId: 'pet-toy', tile: tileIndex(state.layout, 4, 9) },
    ]);
    const events = openUpTo(state, 'grooming');
    expect(events).toContainEqual({ type: 'STAGE_UNLOCKED', stage: 'grooming' });
    expect(state.layout.groomingTables).toHaveLength(2);
    expect(state.layout.groomingWaitSpots.length).toBeGreaterThan(0);
    const toy = state.layout.shelves.find((shelf) => shelf.productId === 'pet-toy');
    expect(toy?.tile).toBe(tileIndex(state.layout, 4, 9));
    expect(isFullyConnected(state.layout)).toBe(true);
    for (const table of state.layout.groomingTables) {
      expect(isWalkable(state.layout, table.tile)).toBe(false);
      expect(isWalkable(state.layout, table.access)).toBe(true);
    }
  });

  it('refuses the renovation while a shelf blocks the way into the new room', () => {
    const state = newGame();
    openUpTo(state, 'shop');
    applyCommands(state, [
      { type: 'PLACE_FURNITURE', productId: 'pet-toy', tile: tileIndex(state.layout, 9, 12) },
    ]);
    const stage = stages[stageIndex('grooming')];
    if (!stage) throw new Error('no grooming stage');
    state.cumulativeRevenue = stage.requires.cumulativeRevenue;
    state.money += stage.renovationCost;
    state.startingCapital += stage.renovationCost;
    const events = applyCommands(state, [{ type: 'BUY_UPGRADE' }]);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'COMMAND_REJECTED', reason: 'PATH_BLOCKED' }),
    );
    expect(state.stage).toBe(stageIndex('shop'));
  });

  it('puts groomers on the hiring list once grooming opens', () => {
    const state = newGame();
    expect(state.candidates.some((candidate) => candidate.role === 'groomer')).toBe(false);
    openUpTo(state, 'grooming');
    expect(state.candidates.filter((candidate) => candidate.role === 'groomer')).toHaveLength(
      config.staff.candidatesPerRole,
    );
    hireGroomer(state);
  });

  it('refuses a groomer when every table already has one', () => {
    const state = newGame();
    openUpTo(state, 'grooming');
    state.layout.groomingTables.forEach(() => hireGroomer(state));
    const candidate = state.candidates.find((item) => item.role === 'groomer');
    expect(
      applyCommands(state, [{ type: 'HIRE_STAFF', candidateId: candidate?.id ?? '' }]),
    ).toContainEqual(expect.objectContaining({ reason: 'NO_FREE_TABLE' }));
  });

  it('lists the services with their prices for the UI only once grooming is open', () => {
    const state = newGame();
    expect(createUiSnapshot(state).services).toEqual([]);
    openUpTo(state, 'grooming');
    expect(createUiSnapshot(state).services.map((service) => service.serviceId)).toEqual(
      services.map((service) => service.id),
    );
  });
});

describe('BUY_UPGRADE after the last stage', () => {
  it('is rejected with MAX_STAGE', () => {
    const state = newGame();
    openUpTo(state, stages.at(-1)?.id ?? 'kiosk');
    expect(applyCommands(state, [{ type: 'BUY_UPGRADE' }])).toContainEqual(
      expect.objectContaining({ type: 'COMMAND_REJECTED', reason: 'MAX_STAGE' }),
    );
  });
});

describe('SET_SERVICE_PRICE', () => {
  it('sets a valid price once grooming is open', () => {
    const state = newGame();
    const set = (price: number) =>
      applyCommands(state, [{ type: 'SET_SERVICE_PRICE', serviceId: 'bath', price }]);
    expect(set(70_000)).toContainEqual(
      expect.objectContaining({ type: 'COMMAND_REJECTED', reason: 'SERVICE_LOCKED' }),
    );
    openUpTo(state, 'grooming');
    expect(set(70_000)).toEqual([]);
    expect(state.servicePrices[0]).toBe(70_000);
    expect(set(0)).toContainEqual(
      expect.objectContaining({ type: 'COMMAND_REJECTED', reason: 'INVALID_PRICE' }),
    );
    expect(
      applyCommands(state, [{ type: 'SET_SERVICE_PRICE', serviceId: 'nails', price: 1 }]),
    ).toContainEqual(expect.objectContaining({ reason: 'UNKNOWN_SERVICE' }));
  });
});

describe('grooming visits', () => {
  function groomingDay(): GameState {
    const state = newGame();
    openUpTo(state, 'grooming');
    step(state, []);
    return state;
  }

  it('drops the pet off, waits, and pays at the table once the groomer is done', () => {
    const state = groomingDay();
    hireGroomer(state);
    const customer = spawnGroomingCustomer(state, { service: 0, pet: 'cat', patience: 120 });
    const money = state.money;
    const events = runVisit(state);
    const price = state.servicePrices[0] ?? 0;
    expect(events).toContainEqual({ type: 'SALE', amount: price, customerId: customer.id });
    expect(state.money).toBe(money + price);
    expect(state.today.groomed).toBe(1);
    expect(state.groomingCustomers).toEqual([]);
  });

  it('gives every waiting customer their own spot, benches first', () => {
    const state = groomingDay();
    // More customers than benches and the tiles next to them.
    const customers = (['cat', 'dog', 'cat', 'dog', 'cat', 'dog', 'cat'] as const).map((pet) =>
      spawnGroomingCustomer(state, { service: 0, pet, patience: 200 }),
    );
    for (let tick = 0; tick < 80; tick++) tickGrooming(state);
    expect(customers.every((customer) => customer.state === 'WAITING')).toBe(true);
    expect(customers.every((customer) => hasArrived(customer))).toBe(true);
    const spots = customers.map((customer) => currentTile(customer));
    expect(new Set(spots).size).toBe(customers.length);
    for (const bench of state.layout.groomingWaitSpots) expect(spots).toContain(bench);
    const workTiles = state.layout.groomingTables.map((table) => table.access);
    for (const spot of spots) {
      expect(isWalkable(state.layout, spot)).toBe(true);
      expect(workTiles).not.toContain(spot);
    }
  });

  it('leaves angry with the pet when nobody grooms it in time', () => {
    const state = groomingDay();
    spawnGroomingCustomer(state, { service: 1, pet: 'dog', patience: 20 });
    const events = runVisit(state);
    expect(events.some((event) => event.type === 'SALE')).toBe(false);
    expect(state.today.groomingLeftAngry).toBe(1);
    expect(state.today.satisfactionSum).toBe(0);
    expect(state.today.satisfactionCount).toBe(1);
  });

  it('serves a second customer at the other table while the first is being groomed', () => {
    const state = groomingDay();
    hireGroomer(state);
    hireGroomer(state);
    spawnGroomingCustomer(state, { service: 1, pet: 'dog', patience: 120 });
    spawnGroomingCustomer(state, { service: 0, pet: 'cat', patience: 120 });
    const tables = new Set<number>();
    for (let tick = 0; tick < 300 && state.groomingCustomers.length > 0; tick++) {
      tickGrooming(state);
      for (const customer of state.groomingCustomers) {
        if (customer.table >= 0) tables.add(customer.table);
      }
    }
    expect(tables).toEqual(new Set([0, 1]));
    expect(state.today.groomed).toBe(2);
  });

  it('finishes a grooming in progress at closing and sends waiting customers home', () => {
    const state = groomingDay();
    hireGroomer(state);
    while (state.tick < TICKS_PER_DAY - 60) step(state, []);
    state.groomingCustomers = [];
    const groomed = spawnGroomingCustomer(state, { service: 1, pet: 'dog', patience: 200 });
    while (!groomed.groomingStarted) tickGrooming(state);
    const events: SimEvent[] = [];
    while (state.tick < TICKS_PER_DAY) events.push(...step(state, []));
    expect(state.groomingCustomers).toEqual([]);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'SALE', customerId: groomed.id }),
    );
    const report = events.find((event) => event.type === 'DAY_ENDED');
    expect(report?.type === 'DAY_ENDED' && report.report.groomed).toBeGreaterThanOrEqual(1);
  });

  it('lets the customer wait again, and never charges, when the groomer is fired mid-grooming', () => {
    const state = groomingDay();
    const groomer = hireGroomer(state);
    const customer = spawnGroomingCustomer(state, { service: 1, pet: 'dog', patience: 30 });
    while (!customer.groomingStarted) tickGrooming(state);
    expect(applyCommands(state, [{ type: 'FIRE_STAFF', personId: groomer.id }])).toEqual([]);
    expect(customer.groomingStarted).toBe(false);
    const events = runVisit(state);
    expect(events.some((event) => event.type === 'SALE')).toBe(false);
    expect(state.today.groomingLeftAngry).toBe(1);
  });

  it('lets running groomings finish as agents when the tab is hidden', () => {
    const state = groomingDay();
    const groomer = hireGroomer(state);
    const busy = spawnGroomingCustomer(state, { service: 1, pet: 'dog', patience: 120 });
    while (!busy.groomingStarted) tickGrooming(state);
    const waiting = spawnGroomingCustomer(state, { service: 0, pet: 'cat', patience: 120 });
    const haircutEnds = state.tick + groomer.timer;
    const events = applyCommands(state, [{ type: 'SET_CUSTOMER_MODE', mode: 'aggregate' }]);
    // The waiting bath is settled at once, booked after the running haircut (one groomer).
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'SALE', customerId: waiting.id }),
    );
    expect(state.groomingCustomers).toEqual([busy]);
    expect(Math.max(...state.tableFreeAtTick)).toBe(haircutEnds + services[0].minutes);
    // The haircut finishes and is paid once, at the table.
    const later = runVisit(state);
    expect(later.filter((event) => event.type === 'SALE')).toEqual([
      expect.objectContaining({ customerId: busy.id }),
    ]);
  });

  it('keeps the table of a groomed pet busy until its owner can collect it', () => {
    const state = groomingDay();
    hireGroomer(state);
    const customer = spawnGroomingCustomer(state, { service: 0, pet: 'cat', patience: 120 });
    while (!customer.groomed) tickGrooming(state);
    applyCommands(state, [{ type: 'SET_CUSTOMER_MODE', mode: 'aggregate' }]);
    expect(state.groomingCustomers).toEqual([customer]);
    expect(state.tableFreeAtTick[customer.table]).toBeGreaterThan(state.tick);
  });

  it('keeps tables booked in the aggregate model busy when the tab is shown again', () => {
    const state = groomingDay();
    hireGroomer(state);
    hireGroomer(state);
    state.tableFreeAtTick = [state.tick + 30, state.tick + 30];
    const customer = spawnGroomingCustomer(state, { service: 0, pet: 'cat', patience: 120 });
    expect(customer.table).toBe(-1);
    for (let tick = 0; tick < 31; tick++) tickGrooming(state);
    expect(customer.table).toBeGreaterThanOrEqual(0);
  });

  it('serves nobody in the aggregate model who could only start after closing', () => {
    const state = groomingDay();
    hireGroomer(state);
    state.customerMode = 'aggregate';
    state.reputation = 100;
    const closing = TICKS_PER_DAY;
    const before = { ...state.today };
    // The last 20 minutes, many times over, with every table busy until well after closing:
    // like agents, they are sent home unscored, not angry (their patience lasts past closing).
    for (let round = 0; round < 400; round++) {
      state.tableFreeAtTick = state.tableFreeAtTick.map(() => closing + 100);
      state.tick = closing - 20 + (round % 19);
      simulateGroomingArrivals(state, []);
    }
    expect(state.today.groomingArrived).toBeGreaterThan(before.groomingArrived);
    expect(state.today.groomed).toBe(before.groomed);
    expect(state.today.groomingLeftAngry).toBe(before.groomingLeftAngry);
    expect(state.today.satisfactionCount).toBe(before.satisfactionCount);
  });

  it('only resets patience when a groomer stops a grooming that had started', () => {
    const state = groomingDay();
    const customer = spawnGroomingCustomer(state, { service: 0, pet: 'cat', patience: 60 });
    while (!customer.petOnTable) tickGrooming(state);
    const since = customer.waitingSinceTick;
    // Hired now, the groomer still has to walk to the table when the job is handed out.
    const groomer = hireGroomer(state);
    tickGrooming(state);
    expect(groomer.state).toBe('MOVING');
    applyCommands(state, [{ type: 'FIRE_STAFF', personId: groomer.id }]);
    expect(customer.groomingStarted).toBe(false);
    expect(customer.waitingSinceTick).toBe(since);
  });

  it('resolves grooming visits instantly in the aggregate model, limited by groomers', () => {
    const withGroomer = groomingDay();
    hireGroomer(withGroomer);
    const without = groomingDay();
    for (const state of [withGroomer, without]) {
      state.customerMode = 'aggregate';
      state.reputation = 90;
      while (state.tick < TICKS_PER_DAY - 1) step(state, []);
    }
    expect(withGroomer.today.groomed).toBeGreaterThan(0);
    expect(without.today.groomed).toBe(0);
    expect(without.today.groomingLeftAngry).toBeGreaterThan(0);
  });
});
