import { expect, it } from 'vitest';
import { bots } from '../balance/bots';
import { runGame } from '../balance/run';

// PLAN Phase 3 DoD: agent and aggregate revenue over 30 days differ by at most 10% on the same seed.
it.each([1, 2, 3, 4, 5])(
  'agent and aggregate revenue stay within 10%% (seed %i)',
  { timeout: 60_000 },
  (seed) => {
    const revenueOf = (customerMode: 'agents' | 'aggregate') =>
      runGame({ seed, days: 30, bot: bots.fair, customerMode }).reports.reduce(
        (sum, report) => sum + report.revenue,
        0,
      );
    const agents = revenueOf('agents');
    const aggregate = revenueOf('aggregate');
    console.log(`seed ${seed}: agents ${agents}, aggregate ${aggregate}`);
    expect(Math.abs(agents - aggregate) / aggregate).toBeLessThanOrEqual(0.1);
  },
);
