import { config } from '../config';
import { record } from '../core/ledger';
import { dayOf } from '../core/time';
import type { DailyStats, DayReport, GameState, SimEvent } from '../core/types';
import { drawCandidates, employeesOf, payWage } from './people';
import { announceNextStage } from './progression';
import { applyDailyReputation } from './reputation';
import { resetStaffForNight } from './staff';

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
    wages: [],
    groomingArrived: 0,
    groomed: 0,
    groomingLeftAngry: 0,
  };
}

/**
 * Runs at closing time, when `state.tick` is already the next day's first tick:
 * daily costs and wages, reputation, report, bankruptcy check, then the night: registers and
 * staff reset, and a new hiring list.
 */
export function endDay(state: GameState, events: SimEvent[]): void {
  const closingTick = state.tick - 1;
  record(state, { tick: closingTick, kind: 'RENT', amount: -config.dailyRent });
  record(state, { tick: closingTick, kind: 'OPERATING_COST', amount: -config.dailyOperatingCost });
  for (const employee of employeesOf(state)) payWage(state, employee, closingTick);
  const { today } = state;
  today.operatingCosts += config.dailyRent + config.dailyOperatingCost;
  const wages = today.wages.reduce((sum, payment) => sum + payment.amount, 0);

  const reputationChange = applyDailyReputation(state);
  announceNextStage(state, events);
  state.negativeDayStreak = state.money < 0 ? state.negativeDayStreak + 1 : 0;

  const report: DayReport = {
    day: dayOf(closingTick),
    revenue: today.revenue,
    costOfGoodsSold: today.costOfGoodsSold,
    operatingCosts: today.operatingCosts,
    netProfit: today.revenue - today.costOfGoodsSold - today.operatingCosts - wages,
    customersArrived: today.customersArrived,
    customersBought: today.customersBought,
    customersLeftAngry: today.customersLeftAngry,
    stockedOut: today.stockedOut,
    wages: today.wages,
    groomingArrived: today.groomingArrived,
    groomed: today.groomed,
    groomingLeftAngry: today.groomingLeftAngry,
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
  state.checkoutFreeAtTick = state.layout.registers.map(() => state.tick);
  state.tableFreeAtTick = state.layout.groomingTables.map(() => state.tick);
  resetStaffForNight(state);
  drawCandidates(state);
}
