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
} from '../core/types';
import { tileX, tileY } from '../world/layout';
import { findPath } from '../world/pathfinding';
import { addSatisfaction, checkout, judgeItem, leaveAngry, settleInstantly } from './customers';

// Customers as walking agents (PLAN section 7).

const OWNER_AGENT_ID = 0;
const LEAVING_STATES: ReadonlySet<CustomerState> = new Set([
  'LEAVING',
  'LEAVING_EMPTY_HANDED',
  'LEAVING_ANGRY',
]);

const currentTile = (customer: Customer) => itemAt(customer.path, customer.step);
const hasArrived = (customer: Customer) => customer.step === customer.path.length - 1;

function shelfAccess(state: GameState, productIndex: number): number {
  const { id } = itemAt(products, productIndex);
  const shelf = state.layout.shelves.find((item) => item.productId === id);
  if (!shelf) throw new Error(`No shelf for ${id}`);
  return shelf.access;
}

function walkTo(state: GameState, customer: Customer, target: number): void {
  const from = currentTile(customer);
  const next = customer.path[customer.step + 1];
  // Mid-step: finish the step towards `next` first, so the agent never jumps back on screen.
  if (customer.progress > 0 && next !== undefined) {
    customer.path = [from, ...(findPath(state.layout, next, target) ?? [next])];
  } else {
    customer.path = [...(findPath(state.layout, from, target) ?? [from])];
    customer.progress = 0;
  }
  customer.step = 0;
}

function facingBetween(state: GameState, from: number, to: number): Facing {
  const dx = tileX(state.layout, to) - tileX(state.layout, from);
  const dy = tileY(state.layout, to) - tileY(state.layout, from);
  if (dx > 0) return 'right';
  if (dx < 0) return 'left';
  return dy < 0 ? 'up' : 'down';
}

/** Moves along the path; returns true once the customer stands on its last tile. */
function walk(state: GameState, customer: Customer): boolean {
  if (hasArrived(customer)) return true;
  customer.progress += config.customers.walkTilesPerTick;
  while (customer.progress >= 1 && !hasArrived(customer)) {
    const from = currentTile(customer);
    customer.step += 1;
    customer.progress -= 1;
    customer.facing = facingBetween(state, from, currentTile(customer));
  }
  if (hasArrived(customer)) customer.progress = 0;
  return hasArrived(customer);
}

function showEmote(state: GameState, customer: Customer, emote: Emote): void {
  customer.emote = emote;
  customer.emoteUntilTick = state.tick + config.customers.emoteTicks;
}

function leave(state: GameState, customer: Customer, leavingState: CustomerState): void {
  customer.state = leavingState;
  walkTo(state, customer, state.layout.door);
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
    path: [state.layout.door],
    step: 0,
    progress: 0,
    facing: 'up',
    timer: 0,
    joinedQueueAtTick: -1,
    waitingSinceTick: -1,
    emote: 'none',
    emoteUntilTick: 0,
  };
  walkTo(state, customer, shelfAccess(state, first));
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
    walkTo(state, customer, shelfAccess(state, next));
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

function updateQueue(state: GameState, events: SimEvent[]): void {
  const { queue } = state.layout;
  // First come, first served: whoever pays, then whoever stands in line longest, then those
  // still walking over from the shelves, in the order they finished shopping.
  const standingSince = (customer: Customer) =>
    customer.waitingSinceTick < 0 ? Number.POSITIVE_INFINITY : customer.waitingSinceTick;
  const line = state.customers
    .filter((customer) => customer.state === 'QUEUING' || customer.state === 'PAYING')
    .sort(
      (a, b) =>
        Number(b.state === 'PAYING') - Number(a.state === 'PAYING') ||
        standingSince(a) - standingSince(b) ||
        a.joinedQueueAtTick - b.joinedQueueAtTick ||
        a.id - b.id,
    );

  line.forEach((customer, position) => {
    if (customer.state !== 'QUEUING') return;
    const slot = itemAt(queue, Math.min(position, queue.length - 1));
    if (hasArrived(customer) && currentTile(customer) !== slot) walkTo(state, customer, slot);
    const inSlot = walk(state, customer) && currentTile(customer) === slot;
    if (inSlot && customer.waitingSinceTick < 0) customer.waitingSinceTick = state.tick;

    const waited = customer.waitingSinceTick < 0 ? 0 : state.tick - customer.waitingSinceTick;
    if (waited > customer.patience) {
      leaveAngry(state, customer.id, customer.basket, events);
      customer.basket = [];
      showEmote(state, customer, 'angry');
      leave(state, customer, 'LEAVING_ANGRY');
      return;
    }
    if (position === 0 && inSlot && state.tick >= state.cashierFreeAtTick) {
      customer.state = 'PAYING';
      customer.timer = customer.serviceMinutes;
      state.cashierFreeAtTick = state.tick + customer.serviceMinutes;
    }
  });
}

/** Advances every customer agent by one tick and removes those who walked out of the door. */
export function updateCustomers(state: GameState, events: SimEvent[]): void {
  for (const customer of state.customers) {
    switch (customer.state) {
      case 'ENTERING':
        if (walk(state, customer)) {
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
        walk(state, customer);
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
  kind: 'customer' | 'owner';
  /** Position in tiles; fractional while walking between two tiles. */
  x: number;
  y: number;
  state: CustomerState | 'IDLE' | 'WORKING';
  facing: Facing;
  emote: Emote;
}

function visibleEmote(state: GameState, customer: Customer): Emote {
  if (customer.state === 'LEAVING_ANGRY') return 'angry';
  return state.tick < customer.emoteUntilTick ? customer.emote : 'none';
}

/** Everything the renderer needs to draw people this tick, owner first. */
export function renderAgents(state: GameState): RenderAgent[] {
  const { layout } = state;
  const serving = state.customers.some((customer) => customer.state === 'PAYING');
  const owner: RenderAgent = {
    id: OWNER_AGENT_ID,
    kind: 'owner',
    x: tileX(layout, layout.cashier),
    y: tileY(layout, layout.cashier),
    state: serving ? 'WORKING' : 'IDLE',
    // Faces the queue (towards the viewer), so the player sees who serves.
    facing: 'down',
    emote: 'none',
  };
  return [
    owner,
    ...state.customers.map((customer): RenderAgent => {
      const from = currentTile(customer);
      const to = customer.path[customer.step + 1] ?? from;
      return {
        id: customer.id,
        kind: 'customer',
        x: tileX(layout, from) + (tileX(layout, to) - tileX(layout, from)) * customer.progress,
        y: tileY(layout, from) + (tileY(layout, to) - tileY(layout, from)) * customer.progress,
        state: customer.state,
        facing: customer.facing,
        emote: visibleEmote(state, customer),
      };
    }),
  ];
}
