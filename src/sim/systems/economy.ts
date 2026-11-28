import { config } from '../config';
import { record } from '../core/ledger';
import { dayOf } from '../core/time';
import type { DailyStats, DayReport, GameState, SimEvent } from '../core/types';
import { closeShop } from './agents';
import { applyDailyReputation } from './reputation';

export function createDailyStats(): DailyStats {
  return {
    revenue: 0,
    costOfGoodsSold: 0,
    operatingCosts: 0,
    customersArrived: 0,
    customersBought: 0,
    customersLeftAngry: 0,
    satisfactionSum: 0,
    satisfactionCount: 0,
    stockedOut: [],
  };
}

/**
 * Runs at closing time, when `state.tick` is already the next day's first tick:
 * daily costs, reputation, report, bankruptcy check, cashier reset.
 */
export function endDay(state: GameState, events: SimEvent[]): void {
  const closingTick = state.tick - 1;
  closeShop(state, events);
  record(state, { tick: closingTick, kind: 'RENT', amount: -config.dailyRent });
  record(state, { tick: closingTick, kind: 'OPERATING_COST', amount: -config.dailyOperatingCost });
  const { today } = state;
  today.operatingCosts += config.dailyRent + config.dailyOperatingCost;

  const reputationChange = applyDailyReputation(state);
  state.negativeDayStreak = state.money < 0 ? state.negativeDayStreak + 1 : 0;

  const report: DayReport = {
    day: dayOf(closingTick),
    revenue: today.revenue,
    costOfGoodsSold: today.costOfGoodsSold,
    operatingCosts: today.operatingCosts,
    netProfit: today.revenue - today.costOfGoodsSold - today.operatingCosts,
    customersArrived: today.customersArrived,
    customersBought: today.customersBought,
    customersLeftAngry: today.customersLeftAngry,
    stockedOut: today.stockedOut,
    reputationChange,
    reputation: state.reputation,
    money: state.money,
  };
  events.push({ type: 'DAY_ENDED', report });

  if (state.negativeDayStreak >= config.bankruptAfterNegativeDays) {
    state.status = 'bankrupt';
    events.push({ type: 'BANKRUPT' });
  }
  state.today = createDailyStats();
  // The night is skipped, so nobody can still be queuing at opening.
  state.cashierFreeAtTick = state.tick;
}
