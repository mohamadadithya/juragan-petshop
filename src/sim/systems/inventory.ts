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

export function deliverOrders(state: GameState): void {
  const today = dayOf(state.tick);
  for (const order of state.pendingOrders) {
    if (order.arrivalDay <= today) stockOf(state, order.productId).shelf += order.quantity;
  }
  state.pendingOrders = state.pendingOrders.filter((order) => order.arrivalDay > today);
}
