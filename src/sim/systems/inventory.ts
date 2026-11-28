import { config } from '../config';
import type { ProductDefinition } from '../content/products';
import { itemAt } from '../core/array';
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

/** Units stockers are carrying from the warehouse to this product's shelf. */
export function carriedQuantity(state: GameState, productId: string): number {
  let units = 0;
  for (const person of state.people) {
    if (person.role !== 'stocker' || person.carrying === 0) continue;
    const job = state.jobs.find((item) => item.id === person.jobId);
    if (job && itemAt(state.inventory, job.target).productId === productId)
      units += person.carrying;
  }
  return units;
}

/** Every unit the shop owns or has ordered: shelf, warehouse, in a stocker's hands, on order. */
export function onHand(state: GameState, productId: string): number {
  const stock = stockOf(state, productId);
  return (
    stock.shelf +
    stock.warehouse +
    carriedQuantity(state, productId) +
    pendingQuantity(state, productId)
  );
}

export function packsThatFit(state: GameState, product: ProductDefinition): number {
  const capacity = config.shelfCapacity + config.warehouseCapacity;
  return Math.floor((capacity - onHand(state, product.id)) / product.packSize);
}

export function packCost(product: ProductDefinition): number {
  return product.packSize * product.costPrice;
}

/** Largest order that fits on the shelf and can be paid for right now. */
export function maxOrderPacks(state: GameState, product: ProductDefinition): number {
  const affordable = Math.floor(Math.max(state.money, 0) / packCost(product));
  return Math.max(0, Math.min(packsThatFit(state, product), affordable));
}

/** Supplier orders due today go into the warehouse. */
export function deliverOrders(state: GameState): void {
  const today = dayOf(state.tick);
  for (const order of state.pendingOrders) {
    if (order.arrivalDay <= today) stockOf(state, order.productId).warehouse += order.quantity;
  }
  state.pendingOrders = state.pendingOrders.filter((order) => order.arrivalDay > today);
}

/**
 * At opening the owner fills every shelf from the warehouse; during the day only stockers do.
 * Ordering is capped at shelf + warehouse capacity, so afterwards the warehouse fits again.
 */
export function fillShelvesAtOpening(state: GameState): void {
  for (const stock of state.inventory) {
    const units = Math.min(stock.warehouse, Math.max(0, config.shelfCapacity - stock.shelf));
    stock.shelf += units;
    stock.warehouse -= units;
  }
}
