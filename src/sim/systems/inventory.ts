import { config } from '../config';
import type { ProductDefinition } from '../content/products';
import { dayOf } from '../core/time';
import type { GameState, ProductStock } from '../core/types';

export function stockOf(state: GameState, productId: string): ProductStock {
  const stock = state.inventory.find((item) => item.productId === productId);
  if (!stock) throw new Error(`Unknown product ${productId}`);
  return stock;
}

export function pendingQuantity(state: GameState, productId: string): number {
  return state.pendingOrders
    .filter((order) => order.productId === productId)
    .reduce((sum, order) => sum + order.quantity, 0);
}

/** Units on the shelf plus units already ordered. */
export function onHand(state: GameState, productId: string): number {
  return stockOf(state, productId).shelf + pendingQuantity(state, productId);
}

export function packsThatFit(state: GameState, product: ProductDefinition): number {
  return Math.floor((config.shelfCapacity - onHand(state, product.id)) / product.packSize);
}

export function packCost(product: ProductDefinition): number {
  return product.packSize * product.costPrice;
}

/** Largest order that fits on the shelf and can be paid for right now. */
export function maxOrderPacks(state: GameState, product: ProductDefinition): number {
  const affordable = Math.floor(Math.max(state.money, 0) / packCost(product));
  return Math.max(0, Math.min(packsThatFit(state, product), affordable));
}

export function deliverOrders(state: GameState): void {
  const today = dayOf(state.tick);
  for (const order of state.pendingOrders) {
    if (order.arrivalDay <= today) stockOf(state, order.productId).shelf += order.quantity;
  }
  state.pendingOrders = state.pendingOrders.filter((order) => order.arrivalDay > today);
}
