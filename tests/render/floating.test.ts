import { describe, expect, it } from 'vitest';
import { floatingTextStart } from '@/render/floating';

const GAP = 16;
const MAX_STACK = 3;

describe('floatingTextStart', () => {
  it('starts above the head when nothing else is rising nearby', () => {
    expect(floatingTextStart([], { x: 100, y: 200 })).toBe(200);
  });

  it('stacks above a text rising close by', () => {
    expect(floatingTextStart([{ x: 110, y: 195 }], { x: 100, y: 200 })).toBe(195 - GAP);
  });

  it('ignores texts in the same column but far above or below (another customer)', () => {
    expect(floatingTextStart([{ x: 100, y: 40 }], { x: 100, y: 200 })).toBe(200);
    expect(floatingTextStart([{ x: 100, y: 400 }], { x: 100, y: 200 })).toBe(200);
  });

  it('never stacks more than a few texts high', () => {
    const column = Array.from({ length: 10 }, (_, index) => ({ x: 100, y: 200 - index * GAP }));
    expect(floatingTextStart(column, { x: 100, y: 200 })).toBe(200 - MAX_STACK * GAP);
  });
});
