import { describe, expect, it } from 'vitest';
import { applyCommand } from '@sim/commands';
import { newGame } from './helpers';

describe('BUY_STOCK', () => {
  it('pays immediately through the ledger and arrives the next day', () => {
    const state = newGame();
    expect(
      applyCommand(state, { type: 'BUY_STOCK', productId: 'cat-dry-food-1kg', packs: 1 }),
    ).toBe(null);
    expect(state.money).toBe(10_000_000 - 380_000);
    expect(state.ledger).toEqual([{ tick: 0, kind: 'STOCK_PURCHASE', amount: -380_000 }]);
    expect(state.pendingOrders).toEqual([
      { productId: 'cat-dry-food-1kg', quantity: 10, arrivalDay: 2 },
    ]);
  });

  it('keeps shelf + pending within shelf capacity', () => {
    const state = newGame();
    const buy = { type: 'BUY_STOCK', productId: 'cat-dry-food-1kg', packs: 1 } as const;
    expect(applyCommand(state, buy)).toBe(null);
    expect(applyCommand(state, buy)).toBe(null);
    expect(applyCommand(state, buy)).toBe('SHELF_FULL');
    expect(applyCommand(state, { ...buy, productId: 'pet-snack', packs: 2 })).toBe('SHELF_FULL');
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
