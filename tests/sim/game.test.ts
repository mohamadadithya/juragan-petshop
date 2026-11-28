import { describe, expect, it } from 'vitest';
import { applyCommands, createGame, step, validateNewGame } from '@/sim';
import { config } from '@/sim/config';
import { products } from '@/sim/content/products';
import { TICKS_PER_DAY } from '@/sim/core/time';
import { deliverOrders, fillShelvesAtOpening } from '@/sim/systems/inventory';
import { newGame } from './helpers';

describe('createGame', () => {
  it('starts with capital, empty shelves at reference prices and a named owner', () => {
    const state = newGame();
    expect(state.money).toBe(config.startingCapital);
    expect(state.startingCapital).toBe(config.startingCapital);
    expect(state.reputation).toBe(config.startingReputation);
    expect(state.tick).toBe(0);
    expect(state.inventory).toEqual(
      products.map((product) => ({
        productId: product.id,
        shelf: 0,
        warehouse: 0,
        price: product.referencePrice,
      })),
    );
    expect(state.people).toEqual([
      { id: 'person-1', name: 'Budi Santoso', gender: 'male', role: 'owner', hiredOnDay: 1 },
    ]);
    expect(Object.keys(state.rng)).toEqual(['customers', 'events', 'staff', 'people', 'grooming']);
  });

  it('keeps the owner gender chosen on the new game screen', () => {
    const state = createGame({
      seed: 1,
      ownerName: 'Sari',
      shopName: 'Toko',
      ownerGender: 'female',
    });
    expect(state.people[0]).toMatchObject({ role: 'owner', gender: 'female' });
    expect(() =>
      createGame({
        seed: 1,
        ownerName: 'Sari',
        shopName: 'Toko',
        ownerGender: 'other' as unknown as 'female',
      }),
    ).toThrow(/gender/);
  });

  it('trims names', () => {
    const state = createGame({ seed: 1, ownerName: '  Sari  ', shopName: ' Toko Sari ' });
    expect(state.people[0]?.name).toBe('Sari');
    expect(state.shopName).toBe('Toko Sari');
  });

  it.each([
    { seed: 1, ownerName: 'B', shopName: 'Toko' },
    { seed: 1, ownerName: 'x'.repeat(25), shopName: 'Toko' },
    { seed: 1, ownerName: 'Budi', shopName: 'T' },
    { seed: 1, ownerName: 'Budi', shopName: 'x'.repeat(33) },
    { seed: -1, ownerName: 'Budi', shopName: 'Toko' },
    { seed: 1.5, ownerName: 'Budi', shopName: 'Toko' },
    { seed: 2 ** 32, ownerName: 'Budi', shopName: 'Toko' },
  ])('rejects invalid options %o', (options) => {
    expect(() => createGame(options)).toThrow();
  });
});

describe('validateNewGame', () => {
  it('reports each name that breaks its length rule, after trimming', () => {
    expect(validateNewGame({ ownerName: ' Budi ', shopName: 'Toko Budi' })).toEqual([]);
    expect(validateNewGame({ ownerName: ' B ', shopName: 'x'.repeat(33) })).toEqual([
      { field: 'ownerName', min: 2, max: 24 },
      { field: 'shopName', min: 2, max: 32 },
    ]);
  });
});

describe('step', () => {
  it('advances one tick and rejects invalid commands with a reason', () => {
    const state = newGame();
    const events = step(state, [{ type: 'SET_PRICE', productId: 'nope', price: 1000 }]);
    expect(state.tick).toBe(1);
    expect(events).toContainEqual({
      type: 'COMMAND_REJECTED',
      command: { type: 'SET_PRICE', productId: 'nope', price: 1000 },
      reason: 'UNKNOWN_PRODUCT',
    });
  });

  it('puts a night order on the shelf before the first customer of the morning', () => {
    const state = newGame();
    while (state.tick < TICKS_PER_DAY) step(state, []);
    step(state, [{ type: 'BUY_STOCK', productId: 'pet-toy', packs: 1 }]);
    expect(state.pendingOrders).toEqual([]);
    expect(state.today.stockedOut).not.toContain('pet-toy');
  });

  it('puts an order placed while preparing on the shelf when day 1 opens', () => {
    const state = newGame();
    applyCommands(state, [{ type: 'BUY_STOCK', productId: 'pet-toy', packs: 1 }]);
    // The same order as the first step: commands, then deliveries and the owner's fill at opening.
    deliverOrders(state);
    expect(state.inventory[4]).toMatchObject({ shelf: 0, warehouse: 10 });
    fillShelvesAtOpening(state);
    expect(state.pendingOrders).toEqual([]);
    expect(state.inventory[4]).toMatchObject({ shelf: 10, warehouse: 0 });
  });

  it('delivers an order placed during the day at the start of the next day', () => {
    const state = newGame();
    step(state, []);
    step(state, [{ type: 'BUY_STOCK', productId: 'pet-toy', packs: 1 }]);
    while (state.tick < TICKS_PER_DAY) step(state, []);
    expect(state.inventory[4]?.shelf).toBe(0);
    expect(state.pendingOrders).toHaveLength(1);

    step(state, []);
    expect(state.pendingOrders).toHaveLength(0);
    expect(state.inventory[4]?.shelf).toBe(10);
  });

  it('fills shelves from the warehouse at opening and keeps the rest in the warehouse', () => {
    const state = newGame();
    const [food, litter] = state.inventory;
    if (!food || !litter) throw new Error('missing stock');
    food.shelf = 40;
    food.warehouse = 30;
    litter.warehouse = 20;
    fillShelvesAtOpening(state);
    expect(food).toMatchObject({ shelf: config.shelfCapacity, warehouse: 20 });
    expect(litter).toMatchObject({ shelf: 20, warehouse: 0 });
  });
});
