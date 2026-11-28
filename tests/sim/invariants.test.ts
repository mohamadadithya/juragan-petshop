import fc from 'fast-check';
import { expect, it } from 'vitest';
import { createGame, hashState, step, type Command, type GameState } from '@/sim';
import { expectAgentsOnWalkableTiles } from './helpers';
import { products } from '@/sim/content/products';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '@/sim/core/time';

const DAYS = 2;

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
);
const schedule = fc.array(
  fc.record({ tick: fc.integer({ min: 0, max: DAYS * TICKS_PER_DAY - 1 }), command }),
  { maxLength: 30 },
);

// PLAN section 10, invariants 1-8 (9 is covered by the customerName tests).
const MAX_VISIT_MINUTES = 120;
function checkInvariants(state: GameState): void {
  const quantities = [
    ...state.inventory.map((stock) => stock.shelf),
    ...state.pendingOrders.map((order) => order.quantity),
  ];
  expect(quantities.every((quantity) => Number.isInteger(quantity) && quantity >= 0)).toBe(true);
  const ledgerTotal = state.ledger.reduce((sum, entry) => sum + entry.amount, 0);
  expect(state.money).toBe(state.startingCapital + ledgerTotal);
  expect(Number.isSafeInteger(state.money)).toBe(true);
  expect(state.ledger.every((entry) => Number.isSafeInteger(entry.amount))).toBe(true);
  expect(state.inventory.every((stock) => Number.isSafeInteger(stock.price))).toBe(true);
  expect(state.reputation >= 0 && state.reputation <= 100).toBe(true);
  expect(() => hashState(state)).not.toThrow();
  const names = state.people.map((person) => person.name);
  expect(names.every((name) => name.trim().length > 0)).toBe(true);
  expect(new Set(names).size).toBe(names.length);
  expectAgentsOnWalkableTiles(state);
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
