import { config } from '../config';
import { products } from '../content/products';
import { itemAt } from '../core/array';
import { record } from '../core/ledger';
import { clamp } from '../core/math';
import {
  floatInRange,
  intInRange,
  nextFloat,
  poisson,
  weightedIndex,
  type RngState,
} from '../core/rng';
import { dayOf, hourOf, isWeekend, TICKS_PER_HOUR } from '../core/time';
import type { GameState, ProductStock, SimEvent } from '../core/types';

// Aggregate mode (PLAN section 7): customers are sampled per hour without walking agents.

export function buyChance(price: number, referencePrice: number, sensitivity: number): number {
  return clamp(1 - sensitivity * (price / referencePrice - 1), config.customers.minBuyChance, 1);
}

function arrivalRate(state: GameState): number {
  const { customers } = config;
  const hourIndex = hourOf(state.tick) - config.openHour;
  const dayFactor = isWeekend(dayOf(state.tick)) ? customers.weekendFactor : 1;
  const reputationFactor = 0.5 + state.reputation / 100;
  return (
    customers.baseRatePerHour *
    itemAt(customers.hourCurve, hourIndex) *
    dayFactor *
    reputationFactor
  );
}

/** Distinct product indexes, drawn by demand weight. */
function pickWishlist(rng: RngState, size: number): number[] {
  const weights: number[] = products.map((product) => product.demandWeight);
  const wishlist: number[] = [];
  for (let i = 0; i < size; i++) {
    const index = weightedIndex(rng, weights);
    wishlist.push(index);
    weights[index] = 0;
  }
  return wishlist;
}

function markStockOut(state: GameState, stock: ProductStock, events: SimEvent[]): void {
  if (state.today.stockedOut.includes(stock.productId)) return;
  state.today.stockedOut.push(stock.productId);
  events.push({ type: 'STOCK_OUT', productId: stock.productId });
}

function addSatisfaction(state: GameState, satisfaction: number): void {
  state.today.satisfactionSum += satisfaction;
  state.today.satisfactionCount += 1;
}

function visit(state: GameState, arrivalTick: number, events: SimEvent[]): void {
  const { customers, satisfaction } = config;
  const rng = state.rng.customers;
  const wishlist = pickWishlist(rng, intInRange(rng, customers.wishlistSize));
  const sensitivity = floatInRange(rng, customers.priceSensitivity);
  const patience = intInRange(rng, customers.patienceMinutes);
  const serviceMinutes = intInRange(rng, customers.serviceMinutes);
  state.today.customersArrived += 1;

  const basket: number[] = [];
  let score = 0;
  for (const index of wishlist) {
    const stock = itemAt(state.inventory, index);
    if (stock.shelf === 0) {
      markStockOut(state, stock, events);
      score += satisfaction.emptyShelf;
      continue;
    }
    const chance = buyChance(stock.price, itemAt(products, index).referencePrice, sensitivity);
    if (nextFloat(rng) >= chance) {
      score += satisfaction.tooExpensive;
      continue;
    }
    stock.shelf -= 1;
    basket.push(index);
    score += satisfaction.bought;
  }

  if (basket.length === 0) {
    addSatisfaction(state, score / wishlist.length);
    return;
  }

  const serviceStart = Math.max(arrivalTick, state.cashierFreeAtTick);
  if (serviceStart - arrivalTick > patience) {
    for (const index of basket) itemAt(state.inventory, index).shelf += 1;
    state.today.customersLeftAngry += 1;
    addSatisfaction(state, 0);
    events.push({ type: 'CUSTOMER_LEFT_ANGRY' });
    return;
  }

  state.cashierFreeAtTick = serviceStart + serviceMinutes;
  let revenue = 0;
  let costOfGoods = 0;
  for (const index of basket) {
    revenue += itemAt(state.inventory, index).price;
    // shortcut: cost of goods uses today's supplier price; track purchase cost once supplier prices change (Phase 5 events).
    costOfGoods += itemAt(products, index).costPrice;
  }
  // Booked at the hour's tick, not the arrival minute, so the ledger stays in tick order.
  record(state, { tick: state.tick, kind: 'SALE', amount: revenue });
  state.today.revenue += revenue;
  state.today.costOfGoodsSold += costOfGoods;
  state.today.customersBought += 1;
  addSatisfaction(state, score / wishlist.length);
  events.push({ type: 'SALE', amount: revenue });
  // Only after checkout: an angry customer puts items back, so the shelf may not stay empty.
  for (const index of basket) {
    const stock = itemAt(state.inventory, index);
    if (stock.shelf === 0) markStockOut(state, stock, events);
  }
}

/**
 * Call at the start of an open hour; simulates every customer arriving during that hour.
 * Prices and stock are read once here, so commands sent mid-hour take effect from the next hour.
 */
export function simulateHour(state: GameState, events: SimEvent[]): void {
  const rng = state.rng.customers;
  const arrivals = poisson(rng, arrivalRate(state));
  const minutes = Array.from({ length: arrivals }, () =>
    intInRange(rng, { min: 0, max: TICKS_PER_HOUR - 1 }),
  );
  minutes.sort((a, b) => a - b);
  for (const minute of minutes) visit(state, state.tick + minute, events);
}
