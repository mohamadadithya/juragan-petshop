// Usage: pnpm bench --agents 50 [--staff 10] [--ticks 3000] [--seed 1]
// Measures sim tick time with a fixed number of customer agents and staff (PLAN section 8).
import { parseArgs } from 'node:util';
import {
  applyCommands,
  createGame,
  drawProfile,
  employeesOf,
  hireableCandidateForTools,
  spawnCustomer,
  step,
} from '@/sim';
import { config } from '@/sim/config';

const { values } = parseArgs({
  options: {
    agents: { type: 'string', default: '50' },
    staff: { type: 'string', default: '0' },
    ticks: { type: 'string', default: '3000' },
    seed: { type: 'string', default: '1' },
  },
});
const agents = Number(values.agents);
const staff = Number(values.staff);
const ticks = Number(values.ticks);
const seed = Number(values.seed);
if (!Number.isInteger(agents) || agents < 0) throw new Error('--agents must be an integer >= 0');
if (!Number.isInteger(ticks) || ticks < 1) throw new Error('--ticks must be a positive integer');
if (!Number.isInteger(staff) || staff < 0 || staff > config.staff.maxStaff) {
  throw new Error(`--staff must be an integer from 0 to ${config.staff.maxStaff}`);
}

const WARM_UP_TICKS = 300;
const state = createGame({ seed, ownerName: 'Bench', shopName: 'Toko Bench' });
while (employeesOf(state).length < staff) {
  const candidate = hireableCandidateForTools(state);
  const rejected = candidate
    ? applyCommands(state, [{ type: 'HIRE_STAFF', candidateId: candidate.id }]).length > 0
    : true;
  if (rejected) throw new Error(`Only ${employeesOf(state).length} staff can be hired`);
}
const durations: number[] = [];

for (let tick = 0; tick < WARM_UP_TICKS + ticks; tick++) {
  // Full warehouse, low shelves and a constant crowd, so customers and staff work every tick.
  for (const stock of state.inventory) {
    stock.shelf = Math.max(stock.shelf, 10);
    stock.warehouse = config.warehouseCapacity;
  }
  while (state.customers.length < agents) spawnCustomer(state, drawProfile(state));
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
    staff,
    ticks,
    p50Ms: Number(at(0.5).toFixed(4)),
    p95Ms: Number(at(0.95).toFixed(4)),
    maxMs: Number((durations.at(-1) ?? 0).toFixed(4)),
  }),
);
