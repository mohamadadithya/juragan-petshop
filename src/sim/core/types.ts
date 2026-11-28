import type { Command, RejectionReason } from '../commands';
import type { ProductId } from '../content/products';
import type { RngState, RngStream } from './rng';

// GameState is plain data only, so it serializes as-is (PLAN section 2).

export interface Person {
  id: string;
  name: string;
  role: 'owner';
  hiredOnDay: number;
}

export interface ProductStock {
  productId: ProductId;
  shelf: number;
  price: number;
}

export interface PendingOrder {
  productId: ProductId;
  quantity: number;
  arrivalDay: number;
}

export type LedgerKind = 'STOCK_PURCHASE' | 'SALE' | 'RENT' | 'OPERATING_COST';

export interface LedgerEntry {
  tick: number;
  kind: LedgerKind;
  /** Signed integer Rupiah: income is positive, spending negative. */
  amount: number;
}

export interface DailyStats {
  revenue: number;
  costOfGoodsSold: number;
  operatingCosts: number;
  customersArrived: number;
  customersBought: number;
  customersLeftAngry: number;
  satisfactionSum: number;
  satisfactionCount: number;
  stockedOut: ProductId[];
}

export interface DayReport {
  day: number;
  revenue: number;
  costOfGoodsSold: number;
  operatingCosts: number;
  netProfit: number;
  customersArrived: number;
  customersBought: number;
  customersLeftAngry: number;
  stockedOut: ProductId[];
  reputationChange: number;
  reputation: number;
  money: number;
}

export interface GameState {
  seed: number;
  tick: number;
  status: 'running' | 'bankrupt';
  shopName: string;
  people: Person[];
  startingCapital: number;
  /** Always startingCapital + sum of ledger amounts; only changed through the ledger. */
  money: number;
  ledger: LedgerEntry[];
  reputation: number;
  /** Same order as `products` in content. */
  inventory: ProductStock[];
  pendingOrders: PendingOrder[];
  negativeDayStreak: number;
  cashierFreeAtTick: number;
  rng: Record<RngStream, RngState>;
  today: DailyStats;
}

export type SimEvent =
  | { type: 'SALE'; amount: number }
  | { type: 'STOCK_OUT'; productId: ProductId }
  | { type: 'CUSTOMER_LEFT_ANGRY' }
  | { type: 'COMMAND_REJECTED'; command: Command; reason: RejectionReason }
  | { type: 'DAY_ENDED'; report: DayReport }
  | { type: 'BANKRUPT' };
