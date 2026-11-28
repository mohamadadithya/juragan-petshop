import { describe, expect, it } from 'vitest';
import { config } from '@/sim/config';
import { step, type SimEvent } from '@/sim';
import { dayOf, TICKS_PER_DAY } from '@/sim/core/time';
import { endDay } from '@/sim/systems/economy';
import { applyDailyReputation } from '@/sim/systems/reputation';
import { newGame } from './helpers';

describe('endDay', () => {
  it('charges daily costs and reports the day', () => {
    const state = newGame();
    const events: SimEvent[] = [];
    for (let tick = 0; tick < TICKS_PER_DAY; tick++) events.push(...step(state, []));
    const dayEnded = events.find((event) => event.type === 'DAY_ENDED');
    expect(dayEnded).toMatchObject({
      report: {
        day: 1,
        revenue: 0,
        costOfGoodsSold: 0,
        operatingCosts: 175_000,
        netProfit: -175_000,
        customersBought: 0,
        money: config.startingCapital - 175_000,
      },
    });
    expect(state.money).toBe(config.startingCapital - 175_000);
    expect(state.today.customersArrived).toBe(0);
  });

  it('books closing costs on the day that closes and frees the registers for the next morning', () => {
    const state = newGame();
    state.checkoutFreeAtTick = [TICKS_PER_DAY + 5, TICKS_PER_DAY + 9];
    state.tick = TICKS_PER_DAY;
    endDay(state, []);
    expect(state.ledger.map((entry) => dayOf(entry.tick))).toEqual([1, 1]);
    expect(state.checkoutFreeAtTick).toEqual([TICKS_PER_DAY, TICKS_PER_DAY]);
  });

  it('goes bankrupt after 3 day ends below zero in a row, then rejects commands', () => {
    const state = newGame();
    state.money = 300_000;
    const events: SimEvent[] = [];
    state.tick = TICKS_PER_DAY;
    endDay(state, events);
    expect(state.negativeDayStreak).toBe(0);
    for (const day of [2, 3, 4]) {
      state.tick = day * TICKS_PER_DAY;
      endDay(state, events);
    }
    expect(state.negativeDayStreak).toBe(3);
    expect(state.status).toBe('bankrupt');
    expect(events.at(-1)).toEqual({ type: 'BANKRUPT' });

    const tick = state.tick;
    expect(step(state, [{ type: 'SET_PRICE', productId: 'pet-toy', price: 1 }])).toEqual([
      {
        type: 'COMMAND_REJECTED',
        command: { type: 'SET_PRICE', productId: 'pet-toy', price: 1 },
        reason: 'GAME_OVER',
      },
    ]);
    expect(state.tick).toBe(tick);
  });

  it('resets the streak after a day ends at or above zero', () => {
    const state = newGame();
    state.money = 100_000;
    state.tick = TICKS_PER_DAY;
    endDay(state, []);
    expect(state.negativeDayStreak).toBe(1);
    state.money = 1_000_000;
    endDay(state, []);
    expect(state.negativeDayStreak).toBe(0);
  });
});

describe('applyDailyReputation', () => {
  it('moves by (average satisfaction - 0.6) x 10', () => {
    const state = newGame();
    state.today.satisfactionSum = 9;
    state.today.satisfactionCount = 10;
    expect(applyDailyReputation(state)).toBeCloseTo(3);
    expect(state.reputation).toBeCloseTo(43);
  });

  it('stays put on a day without customers', () => {
    const state = newGame();
    expect(applyDailyReputation(state)).toBe(0);
    expect(state.reputation).toBe(40);
  });

  it('stays within 0-100', () => {
    const state = newGame();
    state.reputation = 99;
    state.today.satisfactionSum = 1;
    state.today.satisfactionCount = 1;
    applyDailyReputation(state);
    expect(state.reputation).toBe(100);
    state.reputation = 1;
    state.today.satisfactionSum = 0;
    applyDailyReputation(state);
    expect(state.reputation).toBe(0);
  });
});
