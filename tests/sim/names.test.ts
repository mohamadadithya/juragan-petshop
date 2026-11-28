import { describe, expect, it } from 'vitest';
import { FIRST_NAMES, LAST_NAMES, staffName } from '@/sim/content/names';
import { createRng } from '@/sim/core/rng';

const firstNames: readonly string[] = [...FIRST_NAMES.female, ...FIRST_NAMES.male];
const nobodyTaken = () => false;

describe('staffName', () => {
  it('draws "First Last" from the Indonesian name lists', () => {
    const name = staffName(createRng(1, 3), nobodyTaken);
    const [first, last, ...rest] = name.split(' ');
    expect(rest).toEqual([]);
    expect(firstNames).toContain(first);
    expect(LAST_NAMES).toContain(last);
  });

  it('gives the same names for the same seed', () => {
    const draw = (seed: number) => {
      const rng = createRng(seed, 3);
      return Array.from({ length: 5 }, () => staffName(rng, nobodyTaken));
    };
    expect(draw(7)).toEqual(draw(7));
    expect(draw(7)).not.toEqual(draw(8));
  });

  it('draws again when a name is taken', () => {
    const rng = createRng(1, 3);
    const first = staffName(createRng(1, 3), nobodyTaken);
    const second = staffName(rng, (name) => name === first);
    expect(second).not.toBe(first);
  });

  it('adds an initial after 10 taken draws, and the result is free', () => {
    const drawn: string[] = [];
    const taken = (name: string) => {
      if (/ [A-Z]\.$/.test(name)) return name.endsWith(' A.');
      drawn.push(name);
      return true;
    };
    const name = staffName(createRng(1, 3), taken);
    expect(drawn).toHaveLength(10);
    expect(name).toBe(`${drawn.at(-1)} B.`);
  });

  it('always fits the 24-character name rule, even with an initial', () => {
    const longest = Math.max(...firstNames.map((name) => name.length));
    const longestLast = Math.max(...LAST_NAMES.map((name) => name.length));
    expect(longest + 1 + longestLast + ' X.'.length).toBeLessThanOrEqual(24);
  });
});
