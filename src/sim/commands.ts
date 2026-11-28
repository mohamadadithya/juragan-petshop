import { config } from './config';
import { products, type ProductDefinition } from './content/products';
import { itemAt } from './core/array';
import { record } from './core/ledger';
import { dayOf, isClosed } from './core/time';
import type { CustomerMode, GameState, ProductStock, SimEvent } from './core/types';
import { settleAllAgents } from './systems/agents';
import { packCost, packsThatFit } from './systems/inventory';

// productId is a plain string: commands come from the UI and are validated here.
export type Command =
  | { type: 'BUY_STOCK'; productId: string; packs: number }
  | { type: 'SET_PRICE'; productId: string; price: number }
  /** Sent by the worker when the tab is hidden or shown (PLAN section 7), so replays match. */
  | { type: 'SET_CUSTOMER_MODE'; mode: CustomerMode };

export type RejectionReason =
  | 'GAME_OVER'
  | 'UNKNOWN_COMMAND'
  | 'UNKNOWN_PRODUCT'
  | 'INVALID_QUANTITY'
  | 'SHELF_FULL'
  | 'INSUFFICIENT_FUNDS'
  | 'INVALID_PRICE'
  | 'INVALID_MODE';

function buyStock(
  state: GameState,
  product: ProductDefinition,
  stock: ProductStock,
  packs: number,
): RejectionReason | null {
  if (!Number.isSafeInteger(packs) || packs < 1) return 'INVALID_QUANTITY';
  if (packs > packsThatFit(state, product)) return 'SHELF_FULL';
  const cost = packs * packCost(product);
  if (cost > state.money) return 'INSUFFICIENT_FUNDS';

  record(state, { tick: state.tick, kind: 'STOCK_PURCHASE', amount: -cost });
  // A night order belongs to the day that just closed, so it arrives at the next opening.
  const orderDay = isClosed(state.tick) ? dayOf(state.tick) - 1 : dayOf(state.tick);
  state.pendingOrders.push({
    productId: stock.productId,
    quantity: packs * product.packSize,
    arrivalDay: orderDay + config.supplierLeadDays,
  });
  return null;
}

export function maxPriceOf(product: ProductDefinition): number {
  return product.referencePrice * config.maxPriceMultiplier;
}

function setPrice(
  product: ProductDefinition,
  stock: ProductStock,
  price: number,
): RejectionReason | null {
  if (!Number.isSafeInteger(price) || price < 1 || price > maxPriceOf(product)) {
    return 'INVALID_PRICE';
  }
  stock.price = price;
  return null;
}

const CUSTOMER_MODES: readonly CustomerMode[] = ['agents', 'aggregate'];

function setCustomerMode(
  state: GameState,
  mode: CustomerMode,
  events: SimEvent[],
): RejectionReason | null {
  if (!CUSTOMER_MODES.includes(mode)) return 'INVALID_MODE';
  if (mode === 'aggregate' && state.customerMode === 'agents') settleAllAgents(state, events);
  state.customerMode = mode;
  return null;
}

/**
 * Validates and applies one command; returns why it was rejected, or null on success.
 * Events the command causes (e.g. sales when agents are settled) go into `events`.
 */
export function applyCommand(
  state: GameState,
  command: Command,
  events: SimEvent[] = [],
): RejectionReason | null {
  if (state.status !== 'running') return 'GAME_OVER';
  if (command.type === 'SET_CUSTOMER_MODE') return setCustomerMode(state, command.mode, events);
  const index = products.findIndex((product) => product.id === command.productId);
  if (index < 0) return 'UNKNOWN_PRODUCT';
  const product = itemAt(products, index);
  const stock = itemAt(state.inventory, index);

  switch (command.type) {
    case 'BUY_STOCK':
      return buyStock(state, product, stock, command.packs);
    case 'SET_PRICE':
      return setPrice(product, stock, command.price);
    default:
      return 'UNKNOWN_COMMAND';
  }
}
