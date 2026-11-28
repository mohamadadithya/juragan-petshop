import { config } from '../config';
import { customerName } from '../content/names';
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
import type { CustomerProfile, GameState, SimEvent } from '../core/types';
import { spawnCustomer } from './agents';
import { isProductUnlocked } from './progression';
import { isRegisterManned } from './staff';

// Customer rules shared by both modes (PLAN section 7): agents walk through the shop,
// the aggregate mode resolves each visit instantly with the same decisions.

export type ItemOutcome = keyof typeof config.satisfaction;

export function buyChance(price: number, referencePrice: number, sensitivity: number): number {
  return clamp(1 - sensitivity * (price / referencePrice - 1), config.customers.minBuyChance, 1);
}

/** How busy the shop is right now, from the hour, the weekday and the reputation (PLAN
 *  section 6); multiplied by a base rate per hour it gives expected arrivals per hour. */
export function demandFactor(state: GameState): number {
  const { customers } = config;
  const hourIndex = hourOf(state.tick) - config.openHour;
  const dayFactor = isWeekend(dayOf(state.tick)) ? customers.weekendFactor : 1;
  const reputationFactor = 0.5 + state.reputation / 100;
  return itemAt(customers.hourCurve, hourIndex) * dayFactor * reputationFactor;
}

/** Expected customers per hour right now. */
const arrivalRate = (state: GameState) => config.customers.baseRatePerHour * demandFactor(state);

/** Books a sale: ledger, the day's revenue, the stage revenue and the SALE event. */
export function bookSale(
  state: GameState,
  customerId: number,
  revenue: number,
  costOfGoods: number,
  events: SimEvent[],
): void {
  record(state, { tick: state.tick, kind: 'SALE', amount: revenue });
  state.today.revenue += revenue;
  state.cumulativeRevenue += revenue;
  state.today.costOfGoodsSold += costOfGoods;
  events.push({ type: 'SALE', amount: revenue, customerId });
}

/** Distinct product indexes on sale, drawn by demand weight. */
function pickWishlist(state: GameState, rng: RngState, size: number): number[] {
  const weights: number[] = products.map((product, index) =>
    isProductUnlocked(state, index) ? product.demandWeight : 0,
  );
  const wishlist: number[] = [];
  const onSale = weights.filter((weight) => weight > 0).length;
  for (let i = 0; i < Math.min(size, onSale); i++) {
    const index = weightedIndex(rng, weights);
    wishlist.push(index);
    weights[index] = 0;
  }
  return wishlist;
}

export function drawProfile(state: GameState): CustomerProfile {
  const { customers } = config;
  const rng = state.rng.customers;
  return {
    wishlist: pickWishlist(state, rng, intInRange(rng, customers.wishlistSize)),
    sensitivity: floatInRange(rng, customers.priceSensitivity),
    patience: intInRange(rng, customers.patienceMinutes),
    serviceMinutes: intInRange(rng, customers.serviceMinutes),
  };
}

function markStockOut(state: GameState, index: number, events: SimEvent[]): void {
  const { productId } = itemAt(state.inventory, index);
  if (state.today.stockedOut.includes(productId)) return;
  state.today.stockedOut.push(productId);
  events.push({ type: 'STOCK_OUT', productId });
}

export function addSatisfaction(state: GameState, satisfaction: number): void {
  state.today.satisfactionSum += satisfaction;
  state.today.satisfactionCount += 1;
}

/** A customer at a shelf: takes one unit, finds it too expensive, or finds the shelf empty. */
export function judgeItem(
  state: GameState,
  index: number,
  sensitivity: number,
  events: SimEvent[],
): ItemOutcome {
  const stock = itemAt(state.inventory, index);
  if (stock.shelf === 0) {
    markStockOut(state, index, events);
    return 'emptyShelf';
  }
  const chance = buyChance(stock.price, itemAt(products, index).referencePrice, sensitivity);
  if (nextFloat(state.rng.customers) >= chance) return 'tooExpensive';
  stock.shelf -= 1;
  return 'bought';
}

export function checkout(
  state: GameState,
  customerId: number,
  basket: readonly number[],
  satisfaction: number,
  events: SimEvent[],
): void {
  let revenue = 0;
  let costOfGoods = 0;
  for (const index of basket) {
    revenue += itemAt(state.inventory, index).price;
    // shortcut: cost of goods uses today's supplier price; track purchase cost once supplier prices change (Phase 5 events).
    costOfGoods += itemAt(products, index).costPrice;
  }
  bookSale(state, customerId, revenue, costOfGoods, events);
  state.today.customersBought += 1;
  addSatisfaction(state, satisfaction);
  // Only after checkout: an angry customer puts items back, so the shelf may not stay empty.
  for (const index of basket) {
    if (itemAt(state.inventory, index).shelf === 0) markStockOut(state, index, events);
  }
}

export function leaveAngry(
  state: GameState,
  customerId: number,
  basket: readonly number[],
  events: SimEvent[],
): void {
  for (const index of basket) itemAt(state.inventory, index).shelf += 1;
  state.today.customersLeftAngry += 1;
  scoreLeftAngry(state, customerId, events);
}

/** An angry exit scores 0 and is announced by name; callers count it in their own stat. */
export function scoreLeftAngry(state: GameState, customerId: number, events: SimEvent[]): void {
  addSatisfaction(state, 0);
  events.push({
    type: 'CUSTOMER_LEFT_ANGRY',
    customerId,
    customerName: customerName(state.seed, customerId),
  });
}

export interface InstantVisit {
  customerId: number;
  /** Products still to look at; judged now. */
  wishlist: readonly number[];
  basket: number[];
  score: number;
  wishCount: number;
  sensitivity: number;
  patience: number;
  serviceMinutes: number;
}

/** The manned register that can serve soonest (the owner's register is always manned). */
function earliestRegister(state: GameState): number {
  let earliest = 0;
  state.checkoutFreeAtTick.forEach((freeAt, register) => {
    if (isRegisterManned(state, register) && freeAt < itemAt(state.checkoutFreeAtTick, earliest)) {
      earliest = register;
    }
  });
  return earliest;
}

/**
 * The aggregate model's rule for the rest of a visit, all in this tick: look at the remaining
 * shelves, then pay or leave angry, with the cashier modelled as a queue in time.
 */
export function settleInstantly(state: GameState, visit: InstantVisit, events: SimEvent[]): void {
  const basket = [...visit.basket];
  let { score } = visit;
  for (const index of visit.wishlist) {
    const outcome = judgeItem(state, index, visit.sensitivity, events);
    score += config.satisfaction[outcome];
    if (outcome === 'bought') basket.push(index);
  }
  const satisfaction = score / visit.wishCount;
  if (basket.length === 0) {
    addSatisfaction(state, satisfaction);
    return;
  }
  const register = earliestRegister(state);
  const serviceStart = Math.max(state.tick, itemAt(state.checkoutFreeAtTick, register));
  if (serviceStart - state.tick > visit.patience) {
    leaveAngry(state, visit.customerId, basket, events);
    return;
  }
  // Agents take one step up to the counter between customers; the cashier waits meanwhile.
  const stepUpMinutes = 1 / config.customers.walkTilesPerTick;
  state.checkoutFreeAtTick[register] = serviceStart + visit.serviceMinutes + stepUpMinutes;
  checkout(state, visit.customerId, basket, satisfaction, events);
}

/** Customers arriving this tick (Poisson), as agents or resolved instantly per customer mode. */
export function simulateArrivals(state: GameState, events: SimEvent[]): void {
  const rng = state.rng.customers;
  const arrivals = poisson(rng, arrivalRate(state) / TICKS_PER_HOUR);
  for (let i = 0; i < arrivals; i++) {
    const profile = drawProfile(state);
    if (state.customerMode === 'agents') {
      spawnCustomer(state, profile);
      continue;
    }
    state.today.customersArrived += 1;
    settleInstantly(
      state,
      {
        ...profile,
        customerId: state.nextCustomerId++,
        basket: [],
        score: 0,
        wishCount: profile.wishlist.length,
      },
      events,
    );
  }
}
