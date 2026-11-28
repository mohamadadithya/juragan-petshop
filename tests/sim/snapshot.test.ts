import { describe, expect, it } from 'vitest';
import { applyCommands, createUiSnapshot, step } from '@/sim';
import { config } from '@/sim/config';
import { TICKS_PER_DAY } from '@/sim/core/time';
import { newGame } from './helpers';

describe('createUiSnapshot', () => {
  it('describes the shop for the UI without exposing internals', () => {
    const state = newGame();
    applyCommands(state, [{ type: 'BUY_STOCK', productId: 'pet-toy', packs: 2 }]);
    const snapshot = createUiSnapshot(state);

    expect(snapshot).toMatchObject({
      tick: 0,
      day: 1,
      dayOfWeek: 0,
      hour: 8,
      minute: 0,
      status: 'running',
      shopName: 'Toko Budi',
      ownerName: 'Budi Santoso',
      money: config.startingCapital - 300_000,
      reputation: config.startingReputation,
      shelfCapacity: config.shelfCapacity,
      warehouseCapacity: config.warehouseCapacity,
      staff: [],
      maxStaff: config.staff.maxStaff,
      restockBelowShare: config.staff.restockBelowShare,
      staffEnergy: { full: 100, breakBelow: 20, backAt: 80 },
      personNameLength: { min: 2, max: 24 },
      today: { revenue: 0, customersArrived: 0, customersBought: 0, customersLeftAngry: 0 },
    });
    expect(snapshot.products.find((product) => product.productId === 'pet-toy')).toEqual({
      productId: 'pet-toy',
      shelf: 0,
      warehouse: 0,
      pending: 20,
      price: 25_000,
      referencePrice: 25_000,
      costPrice: 15_000,
      packSize: 10,
      packCost: 150_000,
      maxPrice: 250_000,
      maxOrderPacks: 13,
    });
    expect(snapshot.candidates).toEqual(
      state.candidates.map((candidate) => ({ ...candidate, hireRejection: null })),
    );
    expect(snapshot).not.toHaveProperty('ledger');
  });

  it('limits maxOrderPacks by money as well as shelf and warehouse space', () => {
    const state = newGame();
    state.money = 400_000;
    const catFood = createUiSnapshot(state).products.find(
      (product) => product.productId === 'cat-dry-food-1kg',
    );
    expect(catFood?.maxOrderPacks).toBe(1);
    state.money = 0;
    expect(createUiSnapshot(state).products.every((product) => product.maxOrderPacks === 0)).toBe(
      true,
    );
  });

  it('follows the clock', () => {
    const state = newGame();
    for (let tick = 0; tick < TICKS_PER_DAY * 5 + 135; tick++) step(state, []);
    expect(createUiSnapshot(state)).toMatchObject({ day: 6, dayOfWeek: 5, hour: 10, minute: 15 });
  });
});

describe('applyCommands', () => {
  it('applies commands now and returns rejections as events', () => {
    const state = newGame();
    const events = applyCommands(state, [
      { type: 'SET_PRICE', productId: 'pet-toy', price: 30_000 },
      { type: 'SET_PRICE', productId: 'pet-toy', price: 0 },
    ]);
    expect(state.inventory[4]?.price).toBe(30_000);
    expect(state.tick).toBe(0);
    expect(events).toEqual([
      {
        type: 'COMMAND_REJECTED',
        command: { type: 'SET_PRICE', productId: 'pet-toy', price: 0 },
        reason: 'INVALID_PRICE',
      },
    ]);
  });
});

describe('phase', () => {
  it('is preparing before day 1, open during a day and night between days', () => {
    const state = newGame();
    expect(createUiSnapshot(state).phase).toBe('preparing');
    step(state, []);
    expect(createUiSnapshot(state).phase).toBe('open');
    while (state.tick < TICKS_PER_DAY) step(state, []);
    expect(createUiSnapshot(state).phase).toBe('night');
  });
});
