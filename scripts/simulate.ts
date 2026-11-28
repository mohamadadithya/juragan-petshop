// Usage: pnpm simulate --days 365 --bot fair --seed 1 > out.csv
import { parseArgs } from 'node:util';
import type { DayReport } from '@/sim';
import { bots, isBotName } from '../tests/balance/bots';
import { leftAngryShare, runGame } from '../tests/balance/run';

const { values } = parseArgs({
  options: {
    days: { type: 'string', default: '60' },
    bot: { type: 'string', default: 'fair' },
    seed: { type: 'string', default: '1' },
    mode: { type: 'string', default: 'aggregate' },
  },
});

const days = Number(values.days);
const seed = Number(values.seed);
if (!Number.isInteger(days) || days < 1) throw new Error('--days must be a positive integer');
if (!Number.isInteger(seed) || seed < 0) throw new Error('--seed must be a non-negative integer');
if (values.mode !== 'aggregate' && values.mode !== 'agents') {
  throw new Error('--mode must be aggregate or agents');
}
if (!isBotName(values.bot)) {
  throw new Error(`Unknown --bot "${values.bot}"; use one of: ${Object.keys(bots).join(', ')}`);
}

const columns: [string, (report: DayReport) => number | string][] = [
  ['day', (report) => report.day],
  ['revenue', (report) => report.revenue],
  ['cost_of_goods_sold', (report) => report.costOfGoodsSold],
  ['operating_costs', (report) => report.operatingCosts],
  ['net_profit', (report) => report.netProfit],
  ['money', (report) => report.money],
  ['reputation', (report) => report.reputation.toFixed(2)],
  ['customers_arrived', (report) => report.customersArrived],
  ['customers_bought', (report) => report.customersBought],
  ['customers_left_angry', (report) => report.customersLeftAngry],
  ['left_angry_pct', (report) => (leftAngryShare([report]) * 100).toFixed(1)],
  ['stocked_out', (report) => report.stockedOut.join(' ')],
];

const started = performance.now();
const { reports, bankruptDay } = runGame({
  seed,
  days,
  bot: bots[values.bot],
  customerMode: values.mode,
});
const elapsedMs = performance.now() - started;

console.log(columns.map(([header]) => header).join(','));
for (const report of reports) console.log(columns.map(([, value]) => value(report)).join(','));

const bankruptNote = bankruptDay === null ? '' : `, bankrupt on day ${bankruptDay}`;
console.error(
  `${reports.length} days, bot ${values.bot}, seed ${seed}${bankruptNote}: ${elapsedMs.toFixed(0)} ms`,
);
