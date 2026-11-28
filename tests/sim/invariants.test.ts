import fc from 'fast-check';
import { expect, it } from 'vitest';
import { createGame, hashState, step, type Command, type GameState } from '@/sim';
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
);
const schedule = fc.array(
  fc.record({ tick: fc.integer({ min: 0, max: DAYS * TICKS_PER_DAY - 1 }), command }),
  { maxLength: 30 },
);

// PLAN section 10, invariants 1, 2, 3, 6, 7 and 8 (4, 5 and 9 arrive with agents and regulars).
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
}

it('holds every invariant under random seeds and commands', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 2 ** 32 - 1 }), schedule, (seed, commands) => {
      const state = createGame({ seed, ownerName: 'Uji', shopName: 'Toko Uji' });
      while (state.tick < DAYS * TICKS_PER_DAY) {
        const due = commands
          .filter((entry) => entry.tick === state.tick)
          .map((entry) => entry.command);
        step(state, due);
        if (state.tick % TICKS_PER_HOUR === 0) checkInvariants(state);
      }
    }),
    { numRuns: 1000 },
  );
});
