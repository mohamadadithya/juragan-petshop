import { describe, expect, it } from 'vitest';
import { createPlayback } from '@/render/playback';

/** Frames one tick apart at 1x (250 ms), arriving with the worker's 16 ms timer jitter. */
const ARRIVALS = [0, 256, 496, 752, 1008, 1248, 1504, 1760, 2000];

function playedTicks(drawEveryMs: number, untilMs: number) {
  const playback = createPlayback<{ tick: number }>();
  const ticks: number[] = [];
  let next = 0;
  for (let at = 0; at <= untilMs; at += drawEveryMs) {
    while (next < ARRIVALS.length && (ARRIVALS[next] ?? Infinity) <= at) {
      playback.push({ tick: next }, ARRIVALS[next] ?? at);
      next += 1;
    }
    const sample = playback.sample(at);
    if (sample) ticks.push(sample.from.tick + (sample.to.tick - sample.from.tick) * sample.alpha);
  }
  return ticks;
}

describe('playback', () => {
  it('has nothing to show before the first frame', () => {
    expect(createPlayback<{ tick: number }>().sample(0)).toBeNull();
  });

  it('shows the only frame as it is', () => {
    const playback = createPlayback<{ tick: number }>();
    playback.push({ tick: 5 }, 0);
    expect(playback.sample(100)).toEqual({ from: { tick: 5 }, to: { tick: 5 }, alpha: 0 });
  });

  it('plays unevenly arriving frames back at an even pace, never backwards', () => {
    const ticks = playedTicks(16, 2000);
    const steps = ticks.slice(1).map((tick, index) => tick - (ticks[index] ?? tick));
    expect(steps.every((step) => step >= 0)).toBe(true);
    // Once the pace is learned (after the first second), no draw stands still or jumps.
    const settled = steps.slice(Math.ceil(1000 / 16));
    const expected = 16 / 250;
    expect(Math.min(...settled)).toBeGreaterThan(expected * 0.5);
    expect(Math.max(...settled)).toBeLessThan(expected * 1.5);
  });

  it('stops on the newest frame when frames stop (paused)', () => {
    const playback = createPlayback<{ tick: number }>();
    playback.push({ tick: 0 }, 0);
    playback.push({ tick: 1 }, 250);
    playback.push({ tick: 2 }, 500);
    expect(playback.sample(10_000)).toMatchObject({ to: { tick: 2 }, alpha: 1 });
  });

  it('replaces a frame of the same tick (a command applied while paused)', () => {
    const playback = createPlayback<{ tick: number; label: string }>();
    playback.push({ tick: 3, label: 'before' }, 0);
    playback.push({ tick: 3, label: 'after' }, 100);
    expect(playback.sample(200)?.to.label).toBe('after');
  });

  it('starts over when the tick goes back or jumps far (new or loaded game)', () => {
    const playback = createPlayback<{ tick: number }>();
    playback.push({ tick: 400 }, 0);
    playback.push({ tick: 401 }, 250);
    playback.push({ tick: 0 }, 500);
    expect(playback.sample(600)).toEqual({ from: { tick: 0 }, to: { tick: 0 }, alpha: 0 });
    playback.push({ tick: 300 }, 700);
    expect(playback.sample(800)).toEqual({ from: { tick: 300 }, to: { tick: 300 }, alpha: 0 });
  });
});
