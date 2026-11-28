import { describe, expect, it } from 'vitest';
import { hashState } from '@sim/core/hash';

describe('hashState', () => {
  it('ignores key order', () => {
    expect(hashState({ a: 1, b: [1, { c: 'x', d: 2 }] })).toBe(
      hashState({ b: [1, { d: 2, c: 'x' }], a: 1 }),
    );
  });

  it('changes when a value changes', () => {
    expect(hashState({ a: 1 })).not.toBe(hashState({ a: 2 }));
    expect(hashState([1, 2])).not.toBe(hashState([2, 1]));
  });

  it('returns an 8-character hex string', () => {
    expect(hashState({ a: 1 })).toMatch(/^[0-9a-f]{8}$/);
  });

  it.each([
    ['NaN', { a: Number.NaN }],
    ['Infinity', { a: Number.POSITIVE_INFINITY }],
    ['undefined', { a: undefined }],
    ['a function', { a: () => 1 }],
    ['a class instance', { a: new Map() }],
  ])('rejects state containing %s', (_label, state) => {
    expect(() => hashState(state)).toThrow();
  });
});
