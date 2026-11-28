import { config } from '../config';

// 1 tick = 1 game minute while the shop is open; the night is skipped.
export const TICKS_PER_HOUR = 60;
export const TICKS_PER_DAY = (config.closeHour - config.openHour) * TICKS_PER_HOUR;

export function dayOf(tick: number): number {
  return Math.floor(tick / TICKS_PER_DAY) + 1;
}

export function hourOf(tick: number): number {
  return config.openHour + Math.floor((tick % TICKS_PER_DAY) / TICKS_PER_HOUR);
}

/**
 * True between two days: at a day's first tick, before that day's step runs.
 * Game start (tick 0) counts as already open, so day 1 never gets same-day stock.
 */
export function isClosed(tick: number): boolean {
  return tick > 0 && tick % TICKS_PER_DAY === 0;
}

/** 0 = Monday ... 6 = Sunday; day 1 is a Monday. */
export function dayOfWeek(day: number): number {
  return (day - 1) % 7;
}

export function isWeekend(day: number): boolean {
  return dayOfWeek(day) >= 5;
}
