import { describe, expect, it } from 'vitest';
import { config } from '@/sim/config';
import { dayOf, hourOf, isWeekend, TICKS_PER_DAY } from '@/sim/core/time';

describe('time', () => {
  it('has one tick per open minute', () => {
    expect(TICKS_PER_DAY).toBe(720);
    expect(config.customers.hourCurve).toHaveLength(config.closeHour - config.openHour);
  });

  it('maps ticks to day and hour', () => {
    expect(dayOf(0)).toBe(1);
    expect(hourOf(0)).toBe(8);
    expect(hourOf(719)).toBe(19);
    expect(dayOf(720)).toBe(2);
    expect(hourOf(720)).toBe(8);
  });

  it('starts on a Monday, so days 6 and 7 are the weekend', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(isWeekend)).toEqual([
      false,
      false,
      false,
      false,
      false,
      true,
      true,
      false,
    ]);
  });
});
