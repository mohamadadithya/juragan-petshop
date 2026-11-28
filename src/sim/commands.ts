import { config } from './config';
import { products, type ProductDefinition } from './content/products';
import { itemAt } from './core/array';
import { record } from './core/ledger';
import { dayOf, isClosed } from './core/time';
import type { CustomerMode, GameState, ProductStock, SimEvent } from './core/types';
import { services } from './content/services';
import { settleAllAgents } from './systems/agents';
import { settleWaitingGrooming } from './systems/grooming';
import { packCost, packsThatFit } from './systems/inventory';
import { renamePerson } from './systems/people';
import { buyUpgrade, isProductUnlocked, isStageOpen, placeFurniture } from './systems/progression';
import { fireStaff, hireStaff } from './systems/staff';

// productId is a plain string: commands come from the UI and are validated here.
export type Command =
  | { type: 'BUY_STOCK'; productId: string; packs: number }
  | { type: 'SET_PRICE'; productId: string; price: number }
  /** Sent by the worker when the tab is hidden or shown (PLAN section 7), so replays match. */
  | { type: 'SET_CUSTOMER_MODE'; mode: CustomerMode }
  | { type: 'HIRE_STAFF'; candidateId: string }
  | { type: 'FIRE_STAFF'; personId: string }
  | { type: 'RENAME_PERSON'; personId: string; name: string }
  /** Pays the renovation to open the next stage (PLAN section 6). */
  | { type: 'BUY_UPGRADE' }
  /** Moves the shelf of `productId` onto `tile`. */
  | { type: 'PLACE_FURNITURE'; productId: string; tile: number }
  /** Price of a grooming service (PLAN section 6). */
  | { type: 'SET_SERVICE_PRICE'; serviceId: string; price: number };

export type RejectionReason =
  | 'GAME_OVER'
  | 'UNKNOWN_COMMAND'
  | 'UNKNOWN_PRODUCT'
  | 'INVALID_QUANTITY'
  | 'STORAGE_FULL'
  | 'INSUFFICIENT_FUNDS'
  | 'INVALID_PRICE'
  | 'INVALID_MODE'
  | 'UNKNOWN_CANDIDATE'
  | 'STAFF_FULL'
  | 'UNKNOWN_PERSON'
  | 'CANNOT_FIRE_OWNER'
  | 'INVALID_NAME'
  | 'NAME_TAKEN'
  | 'NO_FREE_REGISTER'
  | 'NO_FREE_TABLE'
  | 'PRODUCT_LOCKED'
  | 'MAX_STAGE'
  | 'REQUIREMENTS_NOT_MET'
  | 'SHOP_OPEN'
  | 'LAYOUT_LOCKED'
  | 'INVALID_TILE'
  | 'PATH_BLOCKED'
  | 'UNKNOWN_SERVICE'
  | 'SERVICE_LOCKED';

function buyStock(
  state: GameState,
  product: ProductDefinition,
  stock: ProductStock,
  packs: number,
): RejectionReason | null {
  if (!Number.isSafeInteger(packs) || packs < 1) return 'INVALID_QUANTITY';
  if (packs > packsThatFit(state, product)) return 'STORAGE_FULL';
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

export function maxPriceOf(item: { referencePrice: number }): number {
  return item.referencePrice * config.maxPriceMultiplier;
}

const isValidPrice = (price: number, item: { referencePrice: number }) =>
  Number.isSafeInteger(price) && price >= 1 && price <= maxPriceOf(item);

function setServicePrice(
  state: GameState,
  serviceId: string,
  price: number,
): RejectionReason | null {
  const index = services.findIndex((service) => service.id === serviceId);
  if (index < 0) return 'UNKNOWN_SERVICE';
  if (!isStageOpen(state, 'grooming')) return 'SERVICE_LOCKED';
  if (!isValidPrice(price, itemAt(services, index))) return 'INVALID_PRICE';
  state.servicePrices[index] = price;
  return null;
}

function setPrice(
  product: ProductDefinition,
  stock: ProductStock,
  price: number,
): RejectionReason | null {
  if (!isValidPrice(price, product)) return 'INVALID_PRICE';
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
  if (mode === 'aggregate' && state.customerMode === 'agents') {
    settleAllAgents(state, events);
    settleWaitingGrooming(state, events);
  }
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
  switch (command.type) {
    case 'SET_CUSTOMER_MODE':
      return setCustomerMode(state, command.mode, events);
    case 'HIRE_STAFF':
      return hireStaff(state, command.candidateId);
    case 'FIRE_STAFF':
      return fireStaff(state, command.personId);
    case 'RENAME_PERSON':
      return renamePerson(state, command.personId, command.name);
    case 'BUY_UPGRADE':
      return buyUpgrade(state, events);
    case 'PLACE_FURNITURE':
      return placeFurniture(state, command.productId, command.tile);
    case 'SET_SERVICE_PRICE':
      return setServicePrice(state, command.serviceId, command.price);
  }
  const index = products.findIndex((product) => product.id === command.productId);
  if (index < 0) return 'UNKNOWN_PRODUCT';
  if (!isProductUnlocked(state, index)) return 'PRODUCT_LOCKED';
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
