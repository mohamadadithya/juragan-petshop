import { applyCommand, type Command } from './commands';
import { config } from './config';
import { products } from './content/products';
import type { Range } from './core/math';
import { createRng, RNG_STREAMS, type RngState, type RngStream } from './core/rng';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from './core/time';
import type { GameState, SimEvent } from './core/types';
import { simulateHour } from './systems/customers';
import { createDailyStats, endDay } from './systems/economy';
import { deliverOrders } from './systems/inventory';

export { hashState } from './core/hash';
export type { Command, RejectionReason } from './commands';
export type { DayReport, GameState, SimEvent } from './core/types';

export interface NewGameOptions {
  seed: number;
  ownerName: string;
  shopName: string;
}

const OWNER_NAME_LENGTH = { min: 2, max: 24 };
const SHOP_NAME_LENGTH = { min: 2, max: 32 };

function validName(value: string, length: Range, label: string): string {
  const name = value.trim();
  if (name.length < length.min || name.length > length.max) {
    throw new Error(`${label} must be ${length.min}-${length.max} characters`);
  }
  return name;
}

export function createGame({ seed, ownerName, shopName }: NewGameOptions): GameState {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new Error('Seed must be an unsigned 32-bit integer');
  }
  const rng = Object.fromEntries(
    RNG_STREAMS.map((stream, index) => [stream, createRng(seed, index)]),
  ) as Record<RngStream, RngState>;

  return {
    seed,
    tick: 0,
    status: 'running',
    shopName: validName(shopName, SHOP_NAME_LENGTH, 'Shop name'),
    people: [
      {
        id: 'person-1',
        name: validName(ownerName, OWNER_NAME_LENGTH, 'Owner name'),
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
    rng,
    today: createDailyStats(),
  };
}

function applyCommands(state: GameState, commands: readonly Command[], events: SimEvent[]): void {
  for (const command of commands) {
    const reason = applyCommand(state, command);
    if (reason) events.push({ type: 'COMMAND_REJECTED', command, reason });
  }
}

/**
 * Advances the game by one tick, mutating `state` in place, and returns the events of that tick.
 * Order per tick: commands, deliveries (at opening), customers (each hour), closing.
 */
export function step(state: GameState, commands: readonly Command[]): SimEvent[] {
  const events: SimEvent[] = [];
  if (state.status !== 'running') {
    applyCommands(state, commands, events);
    return events;
  }

  const minuteOfDay = state.tick % TICKS_PER_DAY;
  // Commands first, so orders placed overnight are delivered at this opening.
  applyCommands(state, commands, events);
  if (minuteOfDay === 0) deliverOrders(state);
  if (minuteOfDay % TICKS_PER_HOUR === 0) simulateHour(state, events);

  state.tick += 1;
  if (state.tick % TICKS_PER_DAY === 0) endDay(state, events);
  return events;
}
