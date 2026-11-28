import { config } from '../config';
import { clamp } from '../core/math';
import type { GameState } from '../core/types';

/** Applies `reputation += (average satisfaction - baseline) x gain` and returns the change. */
export function applyDailyReputation(state: GameState): number {
  const { satisfactionSum, satisfactionCount } = state.today;
  if (satisfactionCount === 0) return 0;
  const before = state.reputation;
  const average = satisfactionSum / satisfactionCount;
  state.reputation = clamp(
    before + (average - config.reputationBaseline) * config.reputationGainPerDay,
    0,
    100,
  );
  return state.reputation - before;
}
