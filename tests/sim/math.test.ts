import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { clamp } from '../../src/sim/core/math';

describe('clamp', () => {
  it('keeps a value inside the range', () => {
    expect(clamp(1.5, 0.05, 1)).toBe(1);
    expect(clamp(-3, 0.05, 1)).toBe(0.05);
    expect(clamp(0.4, 0.05, 1)).toBe(0.4);
  });

  it('always returns a value within [min, max]', () => {
    fc.assert(
      fc.property(
        fc.double({ noNaN: true }),
        fc.double({ noNaN: true }),
        fc.double({ noNaN: true }),
        (value, a, b) => {
          const min = Math.min(a, b);
          const max = Math.max(a, b);
          const result = clamp(value, min, max);
          return result >= min && result <= max;
        },
      ),
      { numRuns: 1000 },
    );
  });
});
