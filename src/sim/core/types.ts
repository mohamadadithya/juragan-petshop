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

export interface ShelfPoint {
  productId: ProductId;
  /** The shelf tile itself (not walkable). */
  tile: number;
  /** Walkable tile where customers stand to browse this shelf. */
  access: number;
}

/** Tile grid and points of interest; tiles use the TILE codes in world/layout.ts. */
export interface Layout {
  /** Raised on every layout edit (PLAN section 7). */
  version: number;
  width: number;
  height: number;
  tiles: number[];
  shelves: ShelfPoint[];
  door: number;
  counter: number;
  /** Where the owner stands to serve customers. */
  cashier: number;
  /** Queue slots, first slot next to the counter. */
  queue: number[];
}

export type CustomerMode = 'agents' | 'aggregate';

/** PLAN section 7: the customer state machine. */
export type CustomerState =
  | 'ENTERING'
  | 'BROWSING'
  | 'QUEUING'
  | 'PAYING'
  | 'LEAVING'
  | 'LEAVING_EMPTY_HANDED'
  | 'LEAVING_ANGRY';

export type Emote = 'none' | 'happy' | 'confused' | 'angry';
export type Facing = 'down' | 'right' | 'left' | 'up';

export interface CustomerProfile {
  /** Product indexes still to visit; the first one is the current target. */
  wishlist: number[];
  sensitivity: number;
  /** Minutes a customer waits in the queue before leaving angry. */
  patience: number;
  serviceMinutes: number;
}

export interface Customer extends CustomerProfile {
  id: number;
  state: CustomerState;
  wishCount: number;
  basket: number[];
  score: number;
  /** Tiles to walk; `path[step]` is the current tile, `progress` the way to the next one. */
  path: number[];
  step: number;
  progress: number;
  facing: Facing;
  /** Minutes left while BROWSING or PAYING. */
  timer: number;
  /** Tick the customer joined the queue, and first stood in a queue slot (-1 = not yet). */
  joinedQueueAtTick: number;
  waitingSinceTick: number;
  emote: Emote;
  emoteUntilTick: number;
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
  layout: Layout;
  /** Agents while the tab is visible, aggregate while hidden (PLAN section 7). */
  customerMode: CustomerMode;
  customers: Customer[];
  nextCustomerId: number;
  rng: Record<RngStream, RngState>;
  today: DailyStats;
}

export type SimEvent =
  | { type: 'SALE'; amount: number }
  | { type: 'STOCK_OUT'; productId: ProductId }
  | { type: 'CUSTOMER_LEFT_ANGRY'; customerId: number; customerName: string }
  | { type: 'COMMAND_REJECTED'; command: Command; reason: RejectionReason }
  | { type: 'DAY_ENDED'; report: DayReport }
  | { type: 'BANKRUPT' };
