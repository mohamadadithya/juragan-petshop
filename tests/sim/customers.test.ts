import { describe, expect, it } from 'vitest';
import { config } from '@/sim/config';
import type { GameState, SimEvent } from '@/sim';
import { products } from '@/sim/content/products';
import { TICKS_PER_DAY } from '@/sim/core/time';
import { buyChance, simulateArrivals } from '@/sim/systems/customers';
import { fillShelves, newGame } from './helpers';

/** Aggregate-mode arrivals for every minute of one day, starting at `firstTick`. */
function simulateDay(state: GameState, firstTick = 0): SimEvent[] {
  const events: SimEvent[] = [];
  state.customerMode = 'aggregate';
  for (let tick = firstTick; tick < firstTick + TICKS_PER_DAY; tick++) {
    state.tick = tick;
    simulateArrivals(state, events);
  }
  return events;
}

describe('buyChance', () => {
  it('follows p = clamp(1 - k(price/ref - 1), 0.05, 1)', () => {
    expect(buyChance(50_000, 50_000, 2)).toBe(1);
    expect(buyChance(40_000, 50_000, 2)).toBe(1);
    expect(buyChance(60_000, 50_000, 2)).toBeCloseTo(0.6);
    expect(buyChance(100_000, 50_000, 2)).toBe(0.05);
  });
});

describe('simulateArrivals (aggregate mode)', () => {
  it('sends everyone home empty-handed when shelves are empty', () => {
    const state = newGame();
    const events = simulateDay(state);
    expect(state.today.customersArrived).toBeGreaterThan(0);
    expect(state.today.customersBought).toBe(0);
    expect(state.money).toBe(config.startingCapital);
    expect(state.today.satisfactionSum).toBe(0);
    expect(state.today.stockedOut.length).toBeGreaterThan(0);
    expect(events.some((event) => event.type === 'STOCK_OUT')).toBe(true);
  });

  it('sells stocked items and books revenue and cost of goods', () => {
    const state = newGame();
    fillShelves(state, 20);
    simulateDay(state);
    const sold = state.inventory.map((stock) => 20 - stock.shelf);
    const revenue = sold.reduce(
      (sum, units, index) => sum + units * (state.inventory[index]?.price ?? 0),
      0,
    );
    const cost = sold.reduce(
      (sum, units, index) => sum + units * (products[index]?.costPrice ?? 0),
      0,
    );
    expect(state.today.customersBought).toBeGreaterThan(0);
    expect(state.today.revenue).toBe(revenue);
    expect(state.today.costOfGoodsSold).toBe(cost);
    expect(state.money).toBe(config.startingCapital + revenue);
    expect(state.ledger.every((entry) => entry.kind === 'SALE' && entry.amount > 0)).toBe(true);
  });

  it('makes buyers leave angry and return items when the cashier is busy too long', () => {
    const state = newGame();
    fillShelves(state, 20);
    state.checkoutFreeAtTick = state.checkoutFreeAtTick.map(() => 1_000_000);
    const events = simulateDay(state);
    expect(state.today.customersLeftAngry).toBeGreaterThan(0);
    expect(state.today.customersBought).toBe(0);
    expect(state.inventory.every((stock) => stock.shelf === 20)).toBe(true);
    expect(state.today.stockedOut).toEqual([]);
    expect(events.some((event) => event.type === 'STOCK_OUT')).toBe(false);
    expect(events.filter((event) => event.type === 'CUSTOMER_LEFT_ANGRY')).toHaveLength(
      state.today.customersLeftAngry,
    );
  });

  it('does not report a stock-out when an angry customer puts the last unit back', () => {
    const state = newGame();
    fillShelves(state, 1);
    state.checkoutFreeAtTick = state.checkoutFreeAtTick.map(() => 1_000_000);
    const events = simulateDay(state);
    expect(state.inventory.every((stock) => stock.shelf === 1)).toBe(true);
    expect(state.today.stockedOut).toEqual([]);
    expect(events.some((event) => event.type === 'STOCK_OUT')).toBe(false);
  });

  it('books sales at the current tick, keeping the ledger in tick order', () => {
    const state = newGame();
    fillShelves(state, 20);
    simulateDay(state);
    const ticks = state.ledger.map((entry) => entry.tick);
    expect(ticks).toEqual([...ticks].sort((a, b) => a - b));
  });

  it('brings more customers on weekends', () => {
    let weekday = 0;
    let weekend = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const monday = newGame(seed);
      simulateDay(monday);
      weekday += monday.today.customersArrived;
      const saturday = newGame(seed);
      simulateDay(saturday, 5 * TICKS_PER_DAY);
      weekend += saturday.today.customersArrived;
    }
    expect(weekend / weekday).toBeGreaterThan(1.15);
  });
});
