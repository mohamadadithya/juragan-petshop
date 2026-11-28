import type { Range } from './math';

// sfc32 with its 4-word state kept as plain numbers, so it serializes with GameState.
export type RngState = [number, number, number, number];

// One stream per system, so new draws in one system never shift another (PLAN section 4).
// New streams go at the end: a stream's seed comes from its index.
export const RNG_STREAMS = ['customers', 'events', 'staff', 'people', 'grooming'] as const;
export type RngStream = (typeof RNG_STREAMS)[number];

const GOLDEN_RATIO = 0x9e3779b9;
const UINT32_RANGE = 2 ** 32;

function splitmix32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + GOLDEN_RATIO) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  };
}

/** Stateless 32-bit hash of two numbers, e.g. (seed, id) for names that need no stored state. */
export function hash32(a: number, b: number): number {
  return splitmix32(a ^ Math.imul(b + 1, GOLDEN_RATIO))();
}

export function createRng(seed: number, streamIndex: number): RngState {
  const next = splitmix32(seed ^ Math.imul(streamIndex + 1, GOLDEN_RATIO));
  const rng: RngState = [next(), next(), next(), next()];
  for (let i = 0; i < 12; i++) nextUint32(rng);
  return rng;
}

export function nextUint32(rng: RngState): number {
  const [a, b, c, d] = rng;
  const result = (a + b + d) >>> 0;
  const rotated = ((c << 21) | (c >>> 11)) >>> 0;
  rng[0] = (b ^ (b >>> 9)) >>> 0;
  rng[1] = (c + (c << 3)) >>> 0;
  rng[2] = (rotated + result) >>> 0;
  rng[3] = (d + 1) >>> 0;
  return result;
}

export function nextFloat(rng: RngState): number {
  return nextUint32(rng) / UINT32_RANGE;
}

/** Integer in [min, max], both inclusive. */
export function intInRange(rng: RngState, { min, max }: Range): number {
  return min + Math.floor(nextFloat(rng) * (max - min + 1));
}

export function floatInRange(rng: RngState, { min, max }: Range): number {
  return min + nextFloat(rng) * (max - min);
}

// Knuth's method: fine for the small rates used here (lambda below ~30).
export function poisson(rng: RngState, lambda: number): number {
  const limit = Math.exp(-lambda);
  let count = 0;
  let product = nextFloat(rng);
  while (product > limit) {
    count += 1;
    product *= nextFloat(rng);
  }
  return count;
}

export function weightedIndex(rng: RngState, weights: readonly number[]): number {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let roll = nextFloat(rng) * total;
  for (const [index, weight] of weights.entries()) {
    if (roll < weight) return index;
    roll -= weight;
  }
  // Float rounding left roll >= 0: fall back to the last pickable index.
  let last = -1;
  for (const [index, weight] of weights.entries()) if (weight > 0) last = index;
  if (last < 0) throw new Error('weightedIndex needs at least one positive weight');
  return last;
}
