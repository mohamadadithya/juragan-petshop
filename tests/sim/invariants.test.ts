import fc from 'fast-check';
import { expect, it } from 'vitest';
import { createGame, hashState, step, type Command, type GameState } from '@/sim';
import { employeesOf } from '@/sim/systems/people';
import { expectAgentsOnWalkableTiles } from './helpers';
import { products } from '@/sim/content/products';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '@/sim/core/time';

const DAYS = 2;
/** Candidate and person ids that exist in the first two days (6 candidates a night). */
const personId = fc.integer({ min: 1, max: 24 }).map((number) => `person-${number}`);
const name = fc.constantFrom('Budi Santoso', ' budi santoso ', 'Rina Wulandari', 'Sari', 'X', '');

const productId = fc.constantFrom(...products.map((product) => product.id), 'unknown');
const command: fc.Arbitrary<Command> = fc.oneof(
  fc.record({
    type: fc.constant('BUY_STOCK' as const),
    productId,
    packs: fc.integer({ min: -1, max: 3 }),
  }),
  fc.record({
    type: fc.constant('SET_PRICE' as const),
    productId,
    price: fc.oneof(fc.integer({ min: -1, max: 600_000 }), fc.double()),
  }),
  fc.record({
    type: fc.constant('SET_CUSTOMER_MODE' as const),
    mode: fc.constantFrom('agents' as const, 'aggregate' as const),
  }),
  fc.record({ type: fc.constant('HIRE_STAFF' as const), candidateId: personId }),
  fc.record({ type: fc.constant('FIRE_STAFF' as const), personId }),
  fc.record({ type: fc.constant('RENAME_PERSON' as const), personId, name }),
);
const schedule = fc.array(
  fc.record({ tick: fc.integer({ min: 0, max: DAYS * TICKS_PER_DAY - 1 }), command }),
  { maxLength: 40 },
);

// PLAN section 10, invariants 1-8 (9 is covered by the customerName tests).
const MAX_VISIT_MINUTES = 120;
function checkInvariants(state: GameState): void {
  const quantities = [
    ...state.inventory.flatMap((stock) => [stock.shelf, stock.warehouse]),
    ...state.pendingOrders.map((order) => order.quantity),
    ...employeesOf(state).map((employee) => employee.carrying),
  ];
  expect(quantities.every((quantity) => Number.isInteger(quantity) && quantity >= 0)).toBe(true);
  const ledgerTotal = state.ledger.reduce((sum, entry) => sum + entry.amount, 0);
  expect(state.money).toBe(state.startingCapital + ledgerTotal);
  expect(Number.isSafeInteger(state.money)).toBe(true);
  expect(state.ledger.every((entry) => Number.isSafeInteger(entry.amount))).toBe(true);
  expect(state.inventory.every((stock) => Number.isSafeInteger(stock.price))).toBe(true);
  expect(state.reputation >= 0 && state.reputation <= 100).toBe(true);
  expect(() => hashState(state)).not.toThrow();
  // Invariant 8, also across the hiring list so hiring keeps names unique.
  const names = [...state.people, ...state.candidates].map((person) =>
    person.name.trim().toLocaleLowerCase('id'),
  );
  expect(names.every((name) => name.length > 0)).toBe(true);
  expect(new Set(names).size).toBe(names.length);
  expect(
    employeesOf(state).every((employee) => employee.energy >= 0 && employee.energy <= 100),
  ).toBe(true);
  expectAgentsOnWalkableTiles(state);
}

/** PLAN Phase 4 DoD: no job waits more than 60 game minutes while an idle employee with the
 *  right role exists. Jobs are handed out every tick, so this checks the stricter rule: after a
 *  tick, no waiting job has an idle employee who could take it. */
const ROLE_FOR_JOB = { RESTOCK: 'stocker', SERVE_CHECKOUT: 'cashier' } as const;
function expectNoJobLeftWaiting(state: GameState): void {
  for (const job of state.jobs) {
    if (job.assignee !== null) continue;
    const idle = employeesOf(state).some(
      (employee) => employee.role === ROLE_FOR_JOB[job.kind] && employee.state === 'IDLE',
    );
    expect(idle).toBe(false);
  }
}

it('holds every invariant under random seeds and commands', { timeout: 60_000 }, () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 2 ** 32 - 1 }), schedule, (seed, commands) => {
      const state = createGame({ seed, ownerName: 'Uji', shopName: 'Toko Uji' });
      const firstSeen = new Map<number, number>();
      while (state.tick < DAYS * TICKS_PER_DAY) {
        const due = commands
          .filter((entry) => entry.tick === state.tick)
          .map((entry) => entry.command);
        step(state, due);
        expectNoJobLeftWaiting(state);
        // Invariant 5: every customer who walks in walks out within 120 game minutes.
        for (const customer of state.customers) {
          if (!firstSeen.has(customer.id)) firstSeen.set(customer.id, state.tick);
          expect(state.tick - (firstSeen.get(customer.id) ?? state.tick)).toBeLessThanOrEqual(
            MAX_VISIT_MINUTES,
          );
        }
        if (state.tick % TICKS_PER_HOUR === 0) checkInvariants(state);
      }
    }),
    { numRuns: 1000 },
  );
});
