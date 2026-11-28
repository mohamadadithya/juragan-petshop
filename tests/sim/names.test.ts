import { describe, expect, it } from 'vitest';
import {
  customerIdentity,
  customerName,
  FIRST_NAMES,
  GENDERS,
  LAST_NAMES,
  staffName,
} from '@/sim/content/names';
import { createRng } from '@/sim/core/rng';

const nobodyTaken = () => false;

describe('staffName', () => {
  it('pairs a first and a last name of the same gender', () => {
    const rng = createRng(1, 3);
    for (let i = 0; i < 300; i++) {
      const { name, gender } = staffName(rng, nobodyTaken);
      const [first, last, ...rest] = name.split(' ');
      expect(rest).toEqual([]);
      expect(FIRST_NAMES[gender]).toContain(first);
      expect(LAST_NAMES[gender]).toContain(last);
    }
  });

  it('never gives the same first and last name ("Lestari Lestari")', () => {
    const rng = createRng(3, 3);
    for (let i = 0; i < 3000; i++) {
      const [first, last] = staffName(rng, nobodyTaken).name.split(' ');
      expect(first).not.toBe(last);
    }
  });

  it('keeps clearly female names out of the male first names', () => {
    for (const name of ['Olga', 'Dariati', 'Darsirah', 'Daryani', 'Martani']) {
      expect(FIRST_NAMES.male).not.toContain(name);
    }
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
    const first = staffName(createRng(1, 3), nobodyTaken).name;
    const second = staffName(createRng(1, 3), (name) => name === first).name;
    expect(second).not.toBe(first);
  });

  it('adds an initial after 10 taken draws, and the result is free', () => {
    const drawn: string[] = [];
    const taken = (name: string) => {
      if (/ [A-Z]\.$/.test(name)) return name.endsWith(' A.');
      drawn.push(name);
      return true;
    };
    const { name } = staffName(createRng(1, 3), taken);
    expect(drawn).toHaveLength(10);
    expect(name).toBe(`${drawn.at(-1)} B.`);
  });

  it('always fits the 24-character name rule, even with an initial', () => {
    for (const gender of GENDERS) {
      const longest = Math.max(...FIRST_NAMES[gender].map((name) => name.length));
      const longestLast = Math.max(...LAST_NAMES[gender].map((name) => name.length));
      expect(longest + 1 + longestLast + ' X.'.length).toBeLessThanOrEqual(24);
    }
  });
});

describe('customer identity', () => {
  it('is deterministic, and the salutation matches the gender', () => {
    expect(customerIdentity(42, 7)).toEqual(customerIdentity(42, 7));
    for (let id = 0; id < 300; id++) {
      const { name, gender } = customerIdentity(42, id);
      expect(customerName(42, id)).toBe(name);
      const [salutation, first] = name.split(' ');
      expect(FIRST_NAMES[gender]).toContain(first);
      if (salutation === 'Pak') expect(gender).toBe('male');
      if (salutation === 'Bu') expect(gender).toBe('female');
      expect(['Pak', 'Bu', 'Kak']).toContain(salutation);
    }
  });

  it('gives both genders', () => {
    const genders = new Set(Array.from({ length: 50 }, (_, id) => customerIdentity(42, id).gender));
    expect(genders).toEqual(new Set(GENDERS));
  });
});
