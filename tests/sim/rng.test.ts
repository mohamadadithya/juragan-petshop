import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  createRng,
  floatInRange,
  intInRange,
  nextFloat,
  nextUint32,
  poisson,
  weightedIndex,
} from '@/sim/core/rng';

describe('rng', () => {
  it('repeats the same sequence for the same seed and stream', () => {
    const first = createRng(42, 0);
    const second = createRng(42, 0);
    const a = Array.from({ length: 5 }, () => nextUint32(first));
    const b = Array.from({ length: 5 }, () => nextUint32(second));
    expect(a).toEqual(b);
  });

  it('gives different sequences for different streams of one seed', () => {
    expect(nextUint32(createRng(42, 0))).not.toBe(nextUint32(createRng(42, 1)));
  });

  it('keeps its state as plain uint32 numbers', () => {
    const rng = createRng(7, 2);
    nextUint32(rng);
    for (const word of rng)
      expect(Number.isInteger(word) && word >= 0 && word < 2 ** 32).toBe(true);
  });

  it('nextFloat stays in [0, 1)', () => {
    const rng = createRng(1, 0);
    for (let i = 0; i < 10_000; i++) {
      const value = nextFloat(rng);
      expect(value >= 0 && value < 1).toBe(true);
    }
  });

  it('intInRange and floatInRange stay inside their bounds', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 32 - 1 }),
        fc.integer({ min: -1000, max: 1000 }),
        fc.integer({ min: 0, max: 1000 }),
        (seed, min, span) => {
          const rng = createRng(seed, 0);
          const range = { min, max: min + span };
          const integer = intInRange(rng, range);
          const float = floatInRange(rng, range);
          return (
            Number.isInteger(integer) &&
            integer >= min &&
            integer <= min + span &&
            float >= min &&
            float <= min + span
          );
        },
      ),
    );
  });

  it('poisson has a mean close to lambda', () => {
    const rng = createRng(3, 0);
    const samples = 20_000;
    let total = 0;
    for (let i = 0; i < samples; i++) total += poisson(rng, 6);
    expect(total / samples).toBeCloseTo(6, 1);
    expect(poisson(rng, 0)).toBe(0);
  });

  it('weightedIndex never picks a zero weight and follows the weights', () => {
    const rng = createRng(5, 0);
    const counts = [0, 0, 0];
    for (let i = 0; i < 30_000; i++) {
      const index = weightedIndex(rng, [1, 0, 3]);
      counts[index] = (counts[index] ?? 0) + 1;
    }
    expect(counts[1]).toBe(0);
    expect((counts[2] ?? 0) / (counts[0] ?? 1)).toBeCloseTo(3, 0);
  });

  it('weightedIndex throws when no weight is positive', () => {
    expect(() => weightedIndex(createRng(1, 0), [0, 0])).toThrow();
  });
});
