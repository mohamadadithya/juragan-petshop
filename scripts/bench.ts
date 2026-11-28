// Usage: pnpm bench --agents 50 [--ticks 3000] [--seed 1]
// Measures sim tick time with a fixed number of customer agents (PLAN section 8).
import { parseArgs } from 'node:util';
import { createGame, drawProfile, spawnCustomer, step } from '@/sim';
import { config } from '@/sim/config';

const { values } = parseArgs({
  options: {
    agents: { type: 'string', default: '50' },
    ticks: { type: 'string', default: '3000' },
    seed: { type: 'string', default: '1' },
  },
});
const agents = Number(values.agents);
const ticks = Number(values.ticks);
const seed = Number(values.seed);
if (!Number.isInteger(agents) || agents < 0) throw new Error('--agents must be an integer >= 0');
if (!Number.isInteger(ticks) || ticks < 1) throw new Error('--ticks must be a positive integer');

const WARM_UP_TICKS = 300;
const state = createGame({ seed, ownerName: 'Bench', shopName: 'Toko Bench' });
const durations: number[] = [];

for (let tick = 0; tick < WARM_UP_TICKS + ticks; tick++) {
  // Full shelves and a constant crowd, so every tick does the same kind of work.
  for (const stock of state.inventory) stock.shelf = config.shelfCapacity;
  while (state.customers.length < agents) spawnCustomer(state, drawProfile(state.rng.customers));
  const startedAt = performance.now();
  step(state, []);
  if (tick >= WARM_UP_TICKS) durations.push(performance.now() - startedAt);
}

durations.sort((a, b) => a - b);
const at = (share: number) =>
  durations[Math.min(durations.length - 1, Math.floor(durations.length * share))] ?? 0;
console.log(
  JSON.stringify({
    agents,
    ticks,
    p50Ms: Number(at(0.5).toFixed(4)),
    p95Ms: Number(at(0.95).toFixed(4)),
    maxMs: Number((durations.at(-1) ?? 0).toFixed(4)),
  }),
);
