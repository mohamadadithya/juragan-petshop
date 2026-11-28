import { maxPriceOf } from './commands';
import { config } from './config';
import { products, type ProductId } from './content/products';
import { itemAt } from './core/array';
import { dayOf, dayOfWeek, hourOf, isClosed, TICKS_PER_HOUR } from './core/time';
import type { Candidate, Employee, GameState, StaffRole, StaffState } from './core/types';
import { maxOrderPacks, packCost, pendingQuantity } from './systems/inventory';
import { employeesOf, PERSON_NAME_LENGTH } from './systems/people';
import { freeCashierDesks } from './systems/staff';

// The small, UI-ready view of GameState sent to the main thread at most 4 times per second.

export interface ProductSnapshot {
  productId: ProductId;
  shelf: number;
  warehouse: number;
  pending: number;
  price: number;
  referencePrice: number;
  costPrice: number;
  packSize: number;
  packCost: number;
  maxPrice: number;
  maxOrderPacks: number;
}

export type StaffTask =
  { kind: 'RESTOCK'; productId: ProductId } | { kind: 'SERVE_CHECKOUT'; register: number };

export interface StaffSnapshot {
  id: string;
  name: string;
  role: StaffRole;
  dailyWage: number;
  walkTilesPerTick: number;
  hiredOnDay: number;
  state: StaffState;
  /** Whole points, 0-100. */
  energy: number;
  task: StaffTask | null;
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
  warehouseCapacity: number;
  /** Below this share of shelf capacity a stocker refills the shelf. */
  restockBelowShare: number;
  products: ProductSnapshot[];
  staff: StaffSnapshot[];
  candidates: Candidate[];
  maxStaff: number;
  /** Register desks still free for a hired cashier. */
  freeCashierDesks: number;
  staffEnergy: { full: number; breakBelow: number; backAt: number };
  personNameLength: { min: number; max: number };
  today: {
    revenue: number;
    customersArrived: number;
    customersBought: number;
    customersLeftAngry: number;
  };
}

function taskOf(state: GameState, employee: Employee): StaffTask | null {
  const job = state.jobs.find((item) => item.id === employee.jobId);
  if (!job) return null;
  if (job.kind === 'SERVE_CHECKOUT') return { kind: job.kind, register: job.target };
  return { kind: job.kind, productId: itemAt(state.inventory, job.target).productId };
}

function staffSnapshot(state: GameState, employee: Employee): StaffSnapshot {
  return {
    id: employee.id,
    name: employee.name,
    role: employee.role,
    dailyWage: employee.dailyWage,
    walkTilesPerTick: employee.walkTilesPerTick,
    hiredOnDay: employee.hiredOnDay,
    state: employee.state,
    energy: Math.round(employee.energy),
    task: taskOf(state, employee),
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
    warehouseCapacity: config.warehouseCapacity,
    restockBelowShare: config.staff.restockBelowShare,
    products: products.map((product, index) => ({
      productId: product.id,
      shelf: itemAt(state.inventory, index).shelf,
      warehouse: itemAt(state.inventory, index).warehouse,
      pending: pendingQuantity(state, product.id),
      price: itemAt(state.inventory, index).price,
      referencePrice: product.referencePrice,
      costPrice: product.costPrice,
      packSize: product.packSize,
      packCost: packCost(product),
      maxPrice: maxPriceOf(product),
      maxOrderPacks: maxOrderPacks(state, product),
    })),
    staff: employeesOf(state).map((employee) => staffSnapshot(state, employee)),
    candidates: state.candidates.map((candidate) => ({ ...candidate })),
    maxStaff: config.staff.maxStaff,
    freeCashierDesks: freeCashierDesks(state),
    staffEnergy: {
      full: config.staff.energy.full,
      breakBelow: config.staff.energy.breakBelow,
      backAt: config.staff.energy.backAt,
    },
    personNameLength: PERSON_NAME_LENGTH,
    today: {
      revenue: today.revenue,
      customersArrived: today.customersArrived,
      customersBought: today.customersBought,
      customersLeftAngry: today.customersLeftAngry,
    },
  };
}
