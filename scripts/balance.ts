// Runs every bot over 20 seeds and checks the Phase 1 target bands (PLAN section 10).
import { bots, type Bot } from '../tests/balance/bots';
import { leftAngryShare, runGame, type GameRun } from '../tests/balance/run';

const SEED_COUNT = 20;
const DAYS = 60;
const NEVER = Number.POSITIVE_INFINITY;

function runAllSeeds(bot: Bot): GameRun[] {
  return Array.from({ length: SEED_COUNT }, (_, index) =>
    runGame({ seed: index + 1, days: DAYS, bot }),
  );
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? NEVER;
  if (sorted.length % 2 === 1) return upper;
  return ((sorted[middle - 1] ?? NEVER) + upper) / 2;
}

const medianOf = (runs: GameRun[], metric: (run: GameRun) => number) => median(runs.map(metric));
const firstProfitDay = (run: GameRun) =>
  run.reports.find((report) => report.netProfit > 0)?.day ?? NEVER;
const bankruptDay = (run: GameRun) => run.bankruptDay ?? NEVER;
const finalMoney = (run: GameRun) => run.state.money;
const angryPercent = (run: GameRun) => leftAngryShare(run.reports) * 100;

const runs = {
  passive: runAllSeeds(bots.passive),
  fair: runAllSeeds(bots.fair),
  greedy: runAllSeeds(bots.greedy),
  cheap: runAllSeeds(bots.cheap),
};

const fairProfitDay = medianOf(runs.fair, firstProfitDay);
const fairBankruptRuns = runs.fair.filter((run) => run.bankruptDay !== null).length;
const passiveBankruptDay = medianOf(runs.passive, bankruptDay);
const greedyBankruptDay = medianOf(runs.greedy, bankruptDay);
const fairAngryPercent = medianOf(runs.fair, angryPercent);
const fairMoney = medianOf(runs.fair, finalMoney);
const cheapMoney = medianOf(runs.cheap, finalMoney);

const checks = [
  {
    kpi: 'First day with net profit > 0',
    bot: 'fair',
    target: 'day 2-5',
    value: fairProfitDay,
    pass: fairProfitDay >= 2 && fairProfitDay <= 5,
  },
  {
    kpi: `Seeds bankrupt within ${DAYS} days`,
    bot: 'fair',
    target: '0',
    value: fairBankruptRuns,
    pass: fairBankruptRuns === 0,
  },
  {
    kpi: 'Bankrupt on day',
    bot: 'passive',
    target: '< 20',
    value: passiveBankruptDay,
    pass: passiveBankruptDay < 20,
  },
  {
    kpi: 'Bankrupt on day',
    bot: 'greedy',
    target: '< 30',
    value: greedyBankruptDay,
    pass: greedyBankruptDay < 30,
  },
  {
    kpi: 'Customers left angry (%)',
    bot: 'fair',
    target: '5-15',
    value: Number(fairAngryPercent.toFixed(1)),
    // Enforced from Phase 3, when the queue uses walking agents (PLAN section 10).
    pass: null,
  },
  {
    kpi: `Money on day ${DAYS}: cheap < fair`,
    bot: 'cheap vs fair',
    target: '< fair',
    value: `${cheapMoney} vs ${fairMoney}`,
    pass: cheapMoney < fairMoney,
  },
];

console.log(`Median over ${SEED_COUNT} seeds, ${DAYS} days (Infinity = never)`);
const statusOf = (pass: boolean | null) => {
  if (pass === null) return 'INFO';
  return pass ? 'PASS' : 'FAIL';
};
console.table(checks.map((check) => ({ ...check, pass: statusOf(check.pass) })));
if (checks.some((check) => check.pass === false)) process.exitCode = 1;
