import { config } from '../config';
import { products } from '../content/products';
import { itemAt } from '../core/array';
import { intInRange } from '../core/rng';
import type {
  Customer,
  CustomerProfile,
  CustomerState,
  Emote,
  Facing,
  GameState,
  SimEvent,
  StaffRole,
  StaffState,
} from '../core/types';
import { shelfAccess, tileX, tileY } from '../world/layout';
import { addSatisfaction, checkout, judgeItem, leaveAngry, settleInstantly } from './customers';
import { employeesOf } from './people';
import { isRegisterManned } from './staff';
import { currentTile, hasArrived, positionOf, standingAt, walk, walkTo } from './walking';

// Customers as walking agents (PLAN section 7).

const OWNER_AGENT_ID = 0;
const LEAVING_STATES: ReadonlySet<CustomerState> = new Set([
  'LEAVING',
  'LEAVING_EMPTY_HANDED',
  'LEAVING_ANGRY',
]);

const productShelf = (state: GameState, productIndex: number) =>
  shelfAccess(state.layout, itemAt(products, productIndex).id);

const walkCustomer = (state: GameState, customer: Customer) =>
  walk(state.layout, customer, config.customers.walkTilesPerTick);

function showEmote(state: GameState, customer: Customer, emote: Emote): void {
  customer.emote = emote;
  customer.emoteUntilTick = state.tick + config.customers.emoteTicks;
}

function leave(state: GameState, customer: Customer, leavingState: CustomerState): void {
  customer.state = leavingState;
  customer.register = -1;
  walkTo(state.layout, customer, state.layout.door);
}

export function spawnCustomer(state: GameState, profile: CustomerProfile): Customer {
  const first = profile.wishlist[0];
  if (first === undefined) throw new Error('A customer needs at least one wished product');
  const customer: Customer = {
    ...profile,
    wishlist: [...profile.wishlist],
    id: state.nextCustomerId++,
    state: 'ENTERING',
    wishCount: profile.wishlist.length,
    basket: [],
    score: 0,
    register: -1,
    ...standingAt(state.layout.door, 'up'),
    timer: 0,
    joinedQueueAtTick: -1,
    waitingSinceTick: -1,
    emote: 'none',
    emoteUntilTick: 0,
  };
  walkTo(state.layout, customer, productShelf(state, first));
  state.customers.push(customer);
  state.today.customersArrived += 1;
  return customer;
}

function finishBrowsing(state: GameState, customer: Customer, events: SimEvent[]): void {
  const index = customer.wishlist.shift();
  if (index === undefined) return;
  const outcome = judgeItem(state, index, customer.sensitivity, events);
  customer.score += config.satisfaction[outcome];
  if (outcome === 'bought') customer.basket.push(index);
  if (outcome === 'emptyShelf') showEmote(state, customer, 'confused');

  const next = customer.wishlist[0];
  if (next !== undefined) {
    customer.state = 'ENTERING';
    walkTo(state.layout, customer, productShelf(state, next));
    return;
  }
  if (customer.basket.length === 0) {
    addSatisfaction(state, customer.score / customer.wishCount);
    leave(state, customer, 'LEAVING_EMPTY_HANDED');
    return;
  }
  customer.state = 'QUEUING';
  customer.joinedQueueAtTick = state.tick;
}

/** A manned register that is free and nobody walks to; -1 when there is none. */
function freeRegister(state: GameState): number {
  return state.layout.registers.findIndex(
    (_, register) =>
      isRegisterManned(state, register) &&
      state.tick >= (state.checkoutFreeAtTick[register] ?? 0) &&
      !state.customers.some(
        (customer) =>
          customer.register === register &&
          (customer.state === 'QUEUING' || customer.state === 'PAYING'),
      ),
  );
}

/** Walks to the chosen register and starts paying there, or rejoins the line if it closed. */
function goToRegister(state: GameState, customer: Customer): void {
  if (!walkCustomer(state, customer)) return;
  const register = customer.register;
  if (!isRegisterManned(state, register)) {
    customer.register = -1;
    return;
  }
  customer.state = 'PAYING';
  customer.timer = customer.serviceMinutes;
  state.checkoutFreeAtTick[register] = state.tick + customer.serviceMinutes;
}

/**
 * PLAN section 7: a customer waiting longer than their patience leaves angry, also on the last
 * steps up to the register; the wait counts from first standing in a queue slot.
 */
function ranOutOfPatience(state: GameState, customer: Customer, events: SimEvent[]): boolean {
  const waited = customer.waitingSinceTick < 0 ? 0 : state.tick - customer.waitingSinceTick;
  if (waited <= customer.patience) return false;
  leaveAngry(state, customer.id, customer.basket, events);
  customer.basket = [];
  showEmote(state, customer, 'angry');
  leave(state, customer, 'LEAVING_ANGRY');
  return true;
}

function updateQueue(state: GameState, events: SimEvent[]): void {
  const { queue, registers } = state.layout;
  const line = state.customers.filter(
    (customer) => customer.state === 'QUEUING' || customer.state === 'PAYING',
  );
  for (const customer of line) {
    if (customer.state !== 'QUEUING' || customer.register < 0) continue;
    if (!ranOutOfPatience(state, customer, events)) goToRegister(state, customer);
  }
  // Waiting customers fill the queue slots in front of the open registers' service tiles. This
  // only changes when a cashier starts or stops, so the line does not shuffle back and forth.
  const serviceTiles = new Set(
    registers
      .filter((_, register) => isRegisterManned(state, register))
      .map((register) => register.service),
  );
  const slots = queue.filter((tile) => !serviceTiles.has(tile));
  // First come, first served: whoever stands in line longest, then those still walking over
  // from the shelves, in the order they finished shopping.
  const standingSince = (customer: Customer) =>
    customer.waitingSinceTick < 0 ? Number.POSITIVE_INFINITY : customer.waitingSinceTick;
  const waiting = line
    .filter((customer) => customer.state === 'QUEUING' && customer.register < 0)
    .sort(
      (a, b) =>
        standingSince(a) - standingSince(b) ||
        a.joinedQueueAtTick - b.joinedQueueAtTick ||
        a.id - b.id,
    );

  waiting.forEach((customer, position) => {
    const slot = slots[Math.min(position, slots.length - 1)] ?? itemAt(queue, queue.length - 1);
    if (hasArrived(customer) && currentTile(customer) !== slot) {
      walkTo(state.layout, customer, slot);
    }
    const inSlot = walkCustomer(state, customer) && currentTile(customer) === slot;
    if (inSlot && customer.waitingSinceTick < 0) customer.waitingSinceTick = state.tick;
    if (ranOutOfPatience(state, customer, events)) return;
    // The first in line goes straight to a free register, even before reaching a slot.
    if (position !== 0) return;
    const register = freeRegister(state);
    if (register < 0) return;
    customer.register = register;
    walkTo(state.layout, customer, itemAt(registers, register).service);
    goToRegister(state, customer);
  });
}

/** Advances every customer agent by one tick and removes those who walked out of the door. */
export function updateCustomers(state: GameState, events: SimEvent[]): void {
  for (const customer of state.customers) {
    switch (customer.state) {
      case 'ENTERING':
        if (walkCustomer(state, customer)) {
          customer.state = 'BROWSING';
          customer.timer = intInRange(state.rng.customers, config.customers.browseMinutes);
        }
        break;
      case 'BROWSING':
        customer.timer -= 1;
        if (customer.timer <= 0) finishBrowsing(state, customer, events);
        break;
      case 'PAYING':
        customer.timer -= 1;
        if (customer.timer > 0) break;
        checkout(state, customer.basket, customer.score / customer.wishCount, events);
        showEmote(state, customer, 'happy');
        leave(state, customer, 'LEAVING');
        break;
      case 'QUEUING':
        break;
      default:
        walkCustomer(state, customer);
    }
  }
  updateQueue(state, events);
  state.customers = state.customers.filter(
    (customer) => !(LEAVING_STATES.has(customer.state) && hasArrived(customer)),
  );
}

/**
 * Last minute of the day: customers who still carry items pay at once, the others go home.
 * Runs before the tick advances, so these sales belong to the closing day.
 * shortcut: closing ignores cashier capacity; add a "last call" if late crowds become a problem.
 */
export function closeShop(state: GameState, events: SimEvent[]): void {
  for (const customer of state.customers) {
    if (LEAVING_STATES.has(customer.state)) continue;
    const visited = customer.wishCount - customer.wishlist.length;
    if (customer.basket.length > 0) {
      checkout(state, customer.basket, customer.score / visited, events);
    } else if (visited > 0) {
      addSatisfaction(state, customer.score / visited);
    }
  }
  state.customers = [];
}

/**
 * Switching to the aggregate model: every agent in the shop finishes its visit at once by the
 * aggregate rule, so agents and instant visits never wait on the same cashier.
 */
export function settleAllAgents(state: GameState, events: SimEvent[]): void {
  for (const customer of state.customers) {
    if (LEAVING_STATES.has(customer.state)) continue;
    // Payment already counted from the cashier's point of view: serve it now.
    if (customer.state === 'PAYING') {
      checkout(state, customer.basket, customer.score / customer.wishCount, events);
      continue;
    }
    settleInstantly(state, { ...customer, customerId: customer.id }, events);
  }
  state.customers = [];
}

export interface RenderAgent {
  id: number;
  kind: 'customer' | 'owner' | StaffRole;
  /** Position in tiles; fractional while walking between two tiles. */
  x: number;
  y: number;
  state: CustomerState | StaffState;
  facing: Facing;
  emote: Emote;
}

function visibleEmote(state: GameState, customer: Customer): Emote {
  if (customer.state === 'LEAVING_ANGRY') return 'angry';
  return state.tick < customer.emoteUntilTick ? customer.emote : 'none';
}

/** Everything the renderer needs to draw people this tick: owner, staff, then customers. */
export function renderAgents(state: GameState): RenderAgent[] {
  const { layout } = state;
  const ownerSpot = itemAt(layout.registers, 0).cashier;
  const serving = state.customers.some(
    (customer) => customer.state === 'PAYING' && customer.register === 0,
  );
  const owner: RenderAgent = {
    id: OWNER_AGENT_ID,
    kind: 'owner',
    x: tileX(layout, ownerSpot),
    y: tileY(layout, ownerSpot),
    state: serving ? 'WORKING' : 'IDLE',
    // Faces the queue (towards the viewer), so the player sees who serves.
    facing: 'down',
    emote: 'none',
  };
  const staff = employeesOf(state).map((employee): RenderAgent => ({
    id: employee.agentId,
    kind: employee.role,
    ...positionOf(layout, employee),
    state: employee.state,
    facing: employee.facing,
    emote: 'none',
  }));
  const customers = state.customers.map((customer): RenderAgent => ({
    id: customer.id,
    kind: 'customer',
    ...positionOf(layout, customer),
    state: customer.state,
    facing: customer.facing,
    emote: visibleEmote(state, customer),
  }));
  return [owner, ...staff, ...customers];
}
