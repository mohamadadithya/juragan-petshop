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

/** Day 1 is a Monday, so days 6 and 7 of each week are Saturday and Sunday. */
export function isWeekend(day: number): boolean {
  return (day - 1) % 7 >= 5;
}
