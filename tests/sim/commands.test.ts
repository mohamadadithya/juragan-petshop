import { describe, expect, it } from 'vitest';
import { type Command } from '@/sim';
import { applyCommand } from '@/sim/commands';
import { config } from '@/sim/config';
import { products } from '@/sim/content/products';
import { TICKS_PER_DAY } from '@/sim/core/time';
import { newGame } from './helpers';

describe('BUY_STOCK', () => {
  it('pays immediately through the ledger and arrives at the next opening', () => {
    const state = newGame();
    expect(
      applyCommand(state, { type: 'BUY_STOCK', productId: 'cat-dry-food-1kg', packs: 1 }),
    ).toBe(null);
    expect(state.money).toBe(config.startingCapital - 380_000);
    expect(state.ledger).toEqual([{ tick: 0, kind: 'STOCK_PURCHASE', amount: -380_000 }]);
    expect(state.pendingOrders).toEqual([
      { productId: 'cat-dry-food-1kg', quantity: 10, arrivalDay: 1 },
    ]);
  });

  it.each([
    { label: 'while preparing, before day 1 opens', tick: 0, arrivalDay: 1 },
    { label: 'during day 1', tick: 1, arrivalDay: 2 },
    { label: 'during the day', tick: TICKS_PER_DAY + 1, arrivalDay: 3 },
    { label: 'at night, after day 1 closed', tick: TICKS_PER_DAY, arrivalDay: 2 },
  ])('arrives at the next opening when ordered $label', ({ tick, arrivalDay }) => {
    const state = newGame();
    state.tick = tick;
    applyCommand(state, { type: 'BUY_STOCK', productId: 'pet-toy', packs: 1 });
    expect(state.pendingOrders[0]?.arrivalDay).toBe(arrivalDay);
  });

  it('keeps shelf + warehouse + pending within shelf and warehouse capacity', () => {
    const state = newGame();
    state.money = Number.MAX_SAFE_INTEGER;
    const buy = { type: 'BUY_STOCK', productId: 'pet-toy', packs: 1 } as const;
    const packSize = products.find((product) => product.id === 'pet-toy')?.packSize ?? 0;
    const packsToFill = (config.shelfCapacity + config.warehouseCapacity) / packSize;
    expect(applyCommand(state, { ...buy, packs: packsToFill - 1 })).toBe(null);
    expect(applyCommand(state, buy)).toBe(null);
    expect(applyCommand(state, buy)).toBe('STORAGE_FULL');
  });

  it('rejects orders it cannot pay for', () => {
    const state = newGame();
    state.money = 100_000;
    expect(
      applyCommand(state, { type: 'BUY_STOCK', productId: 'cat-dry-food-1kg', packs: 1 }),
    ).toBe('INSUFFICIENT_FUNDS');
    expect(state.ledger).toEqual([]);
  });

  it.each([0, -1, 1.5, Number.NaN])('rejects %s packs', (packs) => {
    expect(applyCommand(newGame(), { type: 'BUY_STOCK', productId: 'pet-toy', packs })).toBe(
      'INVALID_QUANTITY',
    );
  });

  it('rejects unknown products', () => {
    expect(applyCommand(newGame(), { type: 'BUY_STOCK', productId: 'fish', packs: 1 })).toBe(
      'UNKNOWN_PRODUCT',
    );
  });
});

describe('SET_PRICE', () => {
  it('sets an integer price', () => {
    const state = newGame();
    expect(applyCommand(state, { type: 'SET_PRICE', productId: 'pet-toy', price: 30_000 })).toBe(
      null,
    );
    expect(state.inventory[4]?.price).toBe(30_000);
  });

  it.each([0, -5, 1.5, 250_001])('rejects price %s', (price) => {
    expect(applyCommand(newGame(), { type: 'SET_PRICE', productId: 'pet-toy', price })).toBe(
      'INVALID_PRICE',
    );
  });
});

describe('applyCommand', () => {
  it('rejects a command type it does not know', () => {
    const command = { type: 'BUY_STOK', productId: 'pet-toy', packs: 1 } as unknown as Command;
    expect(applyCommand(newGame(), command)).toBe('UNKNOWN_COMMAND');
  });
});
