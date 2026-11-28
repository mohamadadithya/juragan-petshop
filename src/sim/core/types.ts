import type { Command, RejectionReason } from '../commands';
import type { Gender } from '../content/names';
import type { ProductId } from '../content/products';
import type { StageId } from '../content/stages';
import type { RngState, RngStream } from './rng';

export type { Gender };

// GameState is plain data only, so it serializes as-is (PLAN section 2).

export type Facing = 'down' | 'right' | 'left' | 'up';

/** Anyone who walks the grid: `path[step]` is the current tile, `progress` the way to the next one. */
export interface Walker {
  path: number[];
  step: number;
  progress: number;
  facing: Facing;
}

export type StaffRole = 'cashier' | 'stocker' | 'groomer';

/** Someone on the hiring list; hiring keeps the id, so a candidate becomes that Person. */
export interface Candidate {
  id: string;
  name: string;
  gender: Gender;
  role: StaffRole;
  /** Integer Rupiah, paid at the end of every day worked. */
  dailyWage: number;
  walkTilesPerTick: number;
}

/** PLAN section 7: IDLE -> MOVING -> WORKING -> IDLE, and BREAK when energy runs low. */
export type StaffState = 'IDLE' | 'MOVING' | 'WORKING' | 'BREAK';

export interface Owner {
  id: string;
  name: string;
  /** Chosen on the new game screen. */
  gender: Gender;
  role: 'owner';
  hiredOnDay: number;
}

export interface Employee extends Candidate, Walker {
  hiredOnDay: number;
  /** Id in RENDER_FRAME: negative, so it never clashes with a customer id. */
  agentId: number;
  state: StaffState;
  /** 0-100; drains while on a job, recovers on a break. */
  energy: number;
  jobId: number | null;
  /** Units a stocker carries from the warehouse to the shelf of its job. */
  carrying: number;
  /** Minutes left on a timed step: picking up in the warehouse, or filling a shelf. */
  timer: number;
}

/** Everyone in the company (PLAN section 6); customers are not people. */
export type Person = Owner | Employee;

export type JobKind = 'RESTOCK' | 'SERVE_CHECKOUT' | 'GROOM';

export interface Job {
  id: number;
  kind: JobKind;
  /** Product index for RESTOCK, register index for SERVE_CHECKOUT, table index for GROOM. */
  target: number;
  createdAtTick: number;
  /** Person id of the employee doing it, or null while it waits. */
  assignee: string | null;
}

export interface ProductStock {
  productId: ProductId;
  shelf: number;
  /** Back-room stock; the owner fills the shelves from it at opening, stockers during the day. */
  warehouse: number;
  price: number;
}

export interface PendingOrder {
  productId: ProductId;
  quantity: number;
  arrivalDay: number;
}

export type LedgerKind =
  'STOCK_PURCHASE' | 'SALE' | 'RENT' | 'OPERATING_COST' | 'WAGE' | 'RENOVATION';

export interface LedgerEntry {
  tick: number;
  kind: LedgerKind;
  /** Signed integer Rupiah: income is positive, spending negative. */
  amount: number;
  /** Who a WAGE was paid to, as named at the time ("Gaji — Rina Wulandari"). */
  personName?: string;
}

export interface WagePayment {
  personId: string;
  name: string;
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
  wages: WagePayment[];
  groomingArrived: number;
  groomed: number;
  groomingLeftAngry: number;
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
  wages: WagePayment[];
  groomingArrived: number;
  groomed: number;
  groomingLeftAngry: number;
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

/** A checkout: the owner serves at register 0, hired cashiers at the others. */
export interface Register {
  counter: number;
  /** Where the person serving stands, behind the counter. */
  cashier: number;
  /** Queue tile in front of the counter where the paying customer stands. */
  service: number;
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
  registers: Register[];
  /** Queue slots, first slot next to the first register's counter. */
  queue: number[];
  /** Walkable tile next to the warehouse where stockers pick up stock. */
  warehouse: number;
  /** Where staff rest on a break. */
  breakSpots: number[];
  /** Grooming stage: tables (not walkable) with the tile where the groomer works. */
  groomingTables: { tile: number; access: number }[];
  /** Bench tiles where grooming customers wait for their pet. */
  groomingWaitSpots: number[];
}

export type PetKind = 'cat' | 'dog';

/** PLAN section 6, grooming: arrive, hand the pet over at a table, wait on the bench, collect and
 *  pay at the table, leave; or leave angry when nobody grooms the pet in time. */
export type GroomingState = 'ARRIVING' | 'WAITING' | 'COLLECTING' | 'LEAVING' | 'LEAVING_ANGRY';

export interface GroomingCustomer extends Walker {
  /** Shares the customer id counter, so names come from `customerIdentity` too. */
  id: number;
  /** Index into `services`. */
  service: number;
  pet: PetKind;
  state: GroomingState;
  /** Table reserved for the pet, -1 while waiting for one. */
  table: number;
  petOnTable: boolean;
  /** A groomer started: the customer waits it out instead of leaving angry. */
  groomingStarted: boolean;
  groomed: boolean;
  /** Minutes they wait for a groomer to start before leaving angry. */
  patience: number;
  waitingSinceTick: number;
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

export interface CustomerProfile {
  /** Product indexes still to visit; the first one is the current target. */
  wishlist: number[];
  sensitivity: number;
  /** Minutes a customer waits in the queue before leaving angry. */
  patience: number;
  serviceMinutes: number;
}

export interface Customer extends CustomerProfile, Walker {
  id: number;
  state: CustomerState;
  wishCount: number;
  basket: number[];
  score: number;
  /** Register this customer walks to or pays at; -1 while waiting in line or shopping. */
  register: number;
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
  /** Index into `stages` in content: 0 = kiosk. */
  stage: number;
  /** All sales revenue so far, for the stage requirements. */
  cumulativeRevenue: number;
  /** Highest stage index already announced as available, so it is announced once. */
  announcedStage: number;
  shopName: string;
  people: Person[];
  /** Hiring list, drawn again every night (PLAN section 6). */
  candidates: Candidate[];
  /** Number in the next person id ("person-N"), shared by candidates and people. */
  nextPersonNumber: number;
  jobs: Job[];
  nextJobId: number;
  startingCapital: number;
  /** Always startingCapital + sum of ledger amounts; only changed through the ledger. */
  money: number;
  ledger: LedgerEntry[];
  reputation: number;
  /** Same order as `products` in content. */
  inventory: ProductStock[];
  pendingOrders: PendingOrder[];
  negativeDayStreak: number;
  /** Per register: the tick it can take the next customer. */
  checkoutFreeAtTick: number[];
  layout: Layout;
  /** Agents while the tab is visible, aggregate while hidden (PLAN section 7). */
  customerMode: CustomerMode;
  customers: Customer[];
  nextCustomerId: number;
  /** Same order as `services` in content. */
  servicePrices: number[];
  groomingCustomers: GroomingCustomer[];
  /** Aggregate model: per grooming table, the tick it can take the next pet. */
  tableFreeAtTick: number[];
  rng: Record<RngStream, RngState>;
  today: DailyStats;
}

export type SimEvent =
  | { type: 'SALE'; amount: number; customerId: number }
  | { type: 'STOCK_OUT'; productId: ProductId }
  | { type: 'CUSTOMER_LEFT_ANGRY'; customerId: number; customerName: string }
  | { type: 'COMMAND_REJECTED'; command: Command; reason: RejectionReason }
  | { type: 'DAY_ENDED'; report: DayReport }
  | { type: 'STAGE_AVAILABLE'; stage: StageId }
  | { type: 'STAGE_UNLOCKED'; stage: StageId }
  | { type: 'BANKRUPT' };
