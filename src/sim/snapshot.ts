import { maxPriceOf, type RejectionReason } from './commands';
import { config } from './config';
import { products, type ProductId } from './content/products';
import { itemAt } from './core/array';
import { dayOf, dayOfWeek, hourOf, isClosed, TICKS_PER_HOUR } from './core/time';
import type { Candidate, Employee, GameState, StaffRole, StaffState } from './core/types';
import { maxOrderPacks, packCost, pendingQuantity } from './systems/inventory';
import { services, type ServiceId } from './content/services';
import { stages, type StageDefinition, type StageId } from './content/stages';
import { employeesOf, PERSON_NAME_LENGTH } from './systems/people';
import { hireRejection } from './systems/staff';
import {
  canEditLayout,
  isProductUnlocked,
  isStageOpen,
  nextStage,
  requirementsMet,
} from './systems/progression';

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
  | { kind: 'RESTOCK'; productId: ProductId }
  | { kind: 'SERVE_CHECKOUT'; register: number }
  | { kind: 'GROOM'; table: number };

export interface CandidateSnapshot extends Candidate {
  /** Why hiring this candidate would be rejected now, or null when it would not. */
  hireRejection: RejectionReason | null;
}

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

export interface NextStageSnapshot {
  id: StageId;
  renovationCost: number;
  requires: StageDefinition['requires'];
  /** The requirements are met; the renovation can be paid while the shop is closed. */
  ready: boolean;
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
  stage: StageId;
  nextStage: NextStageSnapshot | null;
  cumulativeRevenue: number;
  canEditLayout: boolean;
  money: number;
  reputation: number;
  shelfCapacity: number;
  warehouseCapacity: number;
  /** Below this share of shelf capacity a stocker refills the shelf. */
  restockBelowShare: number;
  products: ProductSnapshot[];
  staff: StaffSnapshot[];
  candidates: CandidateSnapshot[];
  maxStaff: number;
  staffEnergy: { full: number; breakBelow: number; backAt: number };
  personNameLength: { min: number; max: number };
  today: {
    revenue: number;
    customersArrived: number;
    customersBought: number;
    customersLeftAngry: number;
    groomed: number;
    groomingLeftAngry: number;
  };
  /** Grooming services once grooming is open, otherwise empty. */
  services: ServiceSnapshot[];
}

export interface ServiceSnapshot {
  serviceId: ServiceId;
  price: number;
  referencePrice: number;
  maxPrice: number;
  minutes: number;
}

function taskOf(state: GameState, employee: Employee): StaffTask | null {
  const job = state.jobs.find((item) => item.id === employee.jobId);
  if (!job) return null;
  if (job.kind === 'SERVE_CHECKOUT') return { kind: job.kind, register: job.target };
  if (job.kind === 'GROOM') return { kind: job.kind, table: job.target };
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

function productSnapshot(
  state: GameState,
  product: (typeof products)[number],
  index: number,
): ProductSnapshot {
  return {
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
  };
}

function nextStageSnapshot(state: GameState): NextStageSnapshot | null {
  const next = nextStage(state);
  if (!next) return null;
  return {
    id: next.id as StageId,
    renovationCost: next.renovationCost,
    requires: { ...next.requires },
    ready: requirementsMet(state, next),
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
    stage: itemAt(stages, state.stage).id,
    nextStage: nextStageSnapshot(state),
    cumulativeRevenue: state.cumulativeRevenue,
    canEditLayout: canEditLayout(state),
    money: state.money,
    reputation: state.reputation,
    shelfCapacity: config.shelfCapacity,
    warehouseCapacity: config.warehouseCapacity,
    restockBelowShare: config.staff.restockBelowShare,
    // Only products on sale: locked ones have no shelf yet.
    products: products.flatMap((product, index) =>
      isProductUnlocked(state, index) ? [productSnapshot(state, product, index)] : [],
    ),
    staff: employeesOf(state).map((employee) => staffSnapshot(state, employee)),
    candidates: state.candidates.map((candidate) => ({
      ...candidate,
      hireRejection: hireRejection(state, candidate),
    })),
    maxStaff: config.staff.maxStaff,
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
      groomed: today.groomed,
      groomingLeftAngry: today.groomingLeftAngry,
    },
    services: isStageOpen(state, 'grooming')
      ? services.map((service, index) => ({
          serviceId: service.id,
          price: itemAt(state.servicePrices, index),
          referencePrice: service.referencePrice,
          maxPrice: maxPriceOf(service),
          minutes: service.minutes,
        }))
      : [],
  };
}
