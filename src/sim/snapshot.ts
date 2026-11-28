import { maxPriceOf } from './commands';
import { config } from './config';
import { products, type ProductId } from './content/products';
import { itemAt } from './core/array';
import { dayOf, dayOfWeek, hourOf, isClosed, TICKS_PER_HOUR } from './core/time';
import type { GameState } from './core/types';
import { maxOrderPacks, packCost, pendingQuantity } from './systems/inventory';

// The small, UI-ready view of GameState sent to the main thread at most 4 times per second.

export interface ProductSnapshot {
  productId: ProductId;
  shelf: number;
  pending: number;
  price: number;
  referencePrice: number;
  costPrice: number;
  packSize: number;
  packCost: number;
  maxPrice: number;
  maxOrderPacks: number;
}

/** preparing: before day 1 opens; open: during a day; night: closed between two days. */
export type ShopPhase = 'preparing' | 'open' | 'night';

function phaseOf(tick: number): ShopPhase {
  if (!isClosed(tick)) return 'open';
  return tick === 0 ? 'preparing' : 'night';
}

export interface UiSnapshot {
  tick: number;
  phase: ShopPhase;
  day: number;
  /** 0 = Monday ... 6 = Sunday. */
  dayOfWeek: number;
  hour: number;
  minute: number;
  status: GameState['status'];
  shopName: string;
  ownerName: string;
  money: number;
  reputation: number;
  shelfCapacity: number;
  products: ProductSnapshot[];
  today: {
    revenue: number;
    customersArrived: number;
    customersBought: number;
    customersLeftAngry: number;
  };
}

export function createUiSnapshot(state: GameState): UiSnapshot {
  const day = dayOf(state.tick);
  const { today } = state;
  return {
    tick: state.tick,
    phase: phaseOf(state.tick),
    day,
    dayOfWeek: dayOfWeek(day),
    hour: hourOf(state.tick),
    minute: state.tick % TICKS_PER_HOUR,
    status: state.status,
    shopName: state.shopName,
    ownerName: state.people.find((person) => person.role === 'owner')?.name ?? '',
    money: state.money,
    reputation: state.reputation,
    shelfCapacity: config.shelfCapacity,
    products: products.map((product, index) => ({
      productId: product.id,
      shelf: itemAt(state.inventory, index).shelf,
      pending: pendingQuantity(state, product.id),
      price: itemAt(state.inventory, index).price,
      referencePrice: product.referencePrice,
      costPrice: product.costPrice,
      packSize: product.packSize,
      packCost: packCost(product),
      maxPrice: maxPriceOf(product),
      maxOrderPacks: maxOrderPacks(state, product),
    })),
    today: {
      revenue: today.revenue,
      customersArrived: today.customersArrived,
      customersBought: today.customersBought,
      customersLeftAngry: today.customersLeftAngry,
    },
  };
}
