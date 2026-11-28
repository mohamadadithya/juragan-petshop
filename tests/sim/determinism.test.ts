import { expect, it } from 'vitest';
import { hashState } from '@/sim';
import { bots } from '../balance/bots';
import { runGame } from '../balance/run';

it.each(['aggregate', 'agents'] as const)(
  'same seed and commands give an identical state hash after 90 days (%s mode)',
  { timeout: 60_000 },
  (customerMode) => {
    const first = runGame({ seed: 2026, days: 90, bot: bots.fair, customerMode });
    const second = runGame({ seed: 2026, days: 90, bot: bots.fair, customerMode });
    expect(first.reports).toHaveLength(90);
    expect(hashState(first.state)).toBe(hashState(second.state));
  },
);

it('a different seed gives a different state hash', () => {
  const first = runGame({ seed: 2026, days: 10, bot: bots.fair });
  const second = runGame({ seed: 2027, days: 10, bot: bots.fair });
  expect(hashState(first.state)).not.toBe(hashState(second.state));
});

it('state survives a JSON round trip unchanged', () => {
  const { state } = runGame({ seed: 7, days: 3, bot: bots.fair });
  expect(hashState(JSON.parse(JSON.stringify(state)))).toBe(hashState(state));
});
