import {
  createGame,
  step,
  type CustomerMode,
  type DayReport,
  type GameState,
  type StageId,
} from '@/sim';
import { TICKS_PER_DAY, TICKS_PER_HOUR } from '@/sim/core/time';
import type { Bot } from './bots';

export interface GameRun {
  state: GameState;
  reports: DayReport[];
  bankruptDay: number | null;
  /** Day each stage was opened (renovation paid), counted like report days. */
  stageDays: Partial<Record<StageId, number>>;
}

/** Share of arriving customers who left angry over the given days (0-1). */
export function leftAngryShare(reports: readonly DayReport[]): number {
  const arrived = reports.reduce((sum, report) => sum + report.customersArrived, 0);
  const angry = reports.reduce((sum, report) => sum + report.customersLeftAngry, 0);
  return arrived === 0 ? 0 : angry / arrived;
}

export interface RunOptions {
  seed: number;
  days: number;
  bot: Bot;
  /** PLAN section 7: balancing and simulate.ts use the aggregate model unless told otherwise. */
  customerMode?: CustomerMode;
}

/** Plays `days` days headless, stopping early on bankruptcy. */
export function runGame({ seed, days, bot, customerMode = 'aggregate' }: RunOptions): GameRun {
  const state = createGame({ seed, ownerName: 'Bot', shopName: 'Toko Bot' });
  state.customerMode = customerMode;
  const reports: DayReport[] = [];
  const stageDays: GameRun['stageDays'] = {};
  const endTick = days * TICKS_PER_DAY;
  while (state.tick < endTick && state.status === 'running') {
    const commands = state.tick % TICKS_PER_HOUR === 0 ? bot(state) : [];
    for (const event of step(state, commands)) {
      if (event.type === 'DAY_ENDED') reports.push(event.report);
      // Renovations happen at night: the stage opens with the next day.
      if (event.type === 'STAGE_UNLOCKED') stageDays[event.stage] = reports.length + 1;
    }
  }
  return {
    state,
    reports,
    bankruptDay: state.status === 'bankrupt' ? reports.length : null,
    stageDays,
  };
}
