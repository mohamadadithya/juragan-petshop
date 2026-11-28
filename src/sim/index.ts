import { applyCommand, type Command } from './commands';
import { config } from './config';
import { products } from './content/products';
import { createRng, RNG_STREAMS, type RngState, type RngStream } from './core/rng';
import { TICKS_PER_DAY } from './core/time';
import type { GameState, SimEvent } from './core/types';
import { STARTING_MAP } from './content/maps';
import { closeShop, updateCustomers } from './systems/agents';
import { simulateArrivals } from './systems/customers';
import { createDailyStats, endDay } from './systems/economy';
import { deliverOrders } from './systems/inventory';
import { parseLayout } from './world/layout';
export { tileKinds, type TileKind } from './world/layout';

export { hashState } from './core/hash';
export {
  createUiSnapshot,
  type ProductSnapshot,
  type ShopPhase,
  type UiSnapshot,
} from './snapshot';
export type { Command, RejectionReason } from './commands';
export type { ProductId } from './content/products';
export type { CustomerMode, DayReport, GameState, Layout, SimEvent } from './core/types';
export { customerName } from './content/names';
export { renderAgents, spawnCustomer, type RenderAgent } from './systems/agents';
export { drawProfile } from './systems/customers';

export interface NewGameOptions {
  seed: number;
  ownerName: string;
  shopName: string;
}

export type NameField = 'ownerName' | 'shopName';

export interface NameRuleViolation {
  field: NameField;
  min: number;
  max: number;
}

// PLAN section 6: owner name 2-24 characters, shop name 2-32, counted after trimming.
const NAME_LENGTHS = {
  ownerName: { min: 2, max: 24 },
  shopName: { min: 2, max: 32 },
} as const;

export function validateNewGame(names: Record<NameField, string>): NameRuleViolation[] {
  return (Object.keys(NAME_LENGTHS) as NameField[]).flatMap((field) => {
    const { min, max } = NAME_LENGTHS[field];
    const length = names[field].trim().length;
    return length < min || length > max ? [{ field, min, max }] : [];
  });
}

export function createGame({ seed, ownerName, shopName }: NewGameOptions): GameState {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new Error('Seed must be an unsigned 32-bit integer');
  }
  const violations = validateNewGame({ ownerName, shopName });
  if (violations.length > 0) {
    throw new Error(`Invalid names: ${violations.map((violation) => violation.field).join(', ')}`);
  }
  const rng = Object.fromEntries(
    RNG_STREAMS.map((stream, index) => [stream, createRng(seed, index)]),
  ) as Record<RngStream, RngState>;

  return {
    seed,
    tick: 0,
    status: 'running',
    shopName: shopName.trim(),
    people: [
      {
        id: 'person-1',
        name: ownerName.trim(),
        role: 'owner',
        hiredOnDay: 1,
      },
    ],
    startingCapital: config.startingCapital,
    money: config.startingCapital,
    ledger: [],
    reputation: config.startingReputation,
    inventory: products.map((product) => ({
      productId: product.id,
      shelf: 0,
      price: product.referencePrice,
    })),
    pendingOrders: [],
    negativeDayStreak: 0,
    cashierFreeAtTick: 0,
    layout: parseLayout(STARTING_MAP),
    customerMode: 'agents',
    customers: [],
    nextCustomerId: 1,
    rng,
    today: createDailyStats(),
  };
}

/**
 * Applies commands at the current tick (same effect as passing them to the next `step`)
 * and returns a COMMAND_REJECTED event for each one that fails validation.
 */
export function applyCommands(state: GameState, commands: readonly Command[]): SimEvent[] {
  const events: SimEvent[] = [];
  for (const command of commands) {
    const reason = applyCommand(state, command, events);
    if (reason) events.push({ type: 'COMMAND_REJECTED', command, reason });
  }
  return events;
}

/**
 * Advances the game by one tick, mutating `state` in place, and returns the events of that tick.
 * Order per tick: commands, deliveries (at opening), customer agents, new arrivals,
 * closing the shop (last minute), end of day.
 */
export function step(state: GameState, commands: readonly Command[]): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.status !== 'running') return applyCommands(state, commands);

  const minuteOfDay = state.tick % TICKS_PER_DAY;
  // Commands first, so orders placed overnight are delivered at this opening.
  events.push(...applyCommands(state, commands));
  if (minuteOfDay === 0) deliverOrders(state);
  updateCustomers(state, events);
  simulateArrivals(state, events);
  if (minuteOfDay === TICKS_PER_DAY - 1) closeShop(state, events);

  state.tick += 1;
  if (state.tick % TICKS_PER_DAY === 0) endDay(state, events);
  return events;
}
