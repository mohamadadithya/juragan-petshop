// Plays RENDER_FRAMEs back by their tick number, a little behind the newest one. Frames arrive
// unevenly (the worker's 16 ms timer, message delivery), so timing motion by arrival made
// people stop and start; a steady playback clock gives even motion. Pure, so it is unit-tested.

export interface PlaybackSample<T> {
  from: T;
  to: T;
  /** 0 = at `from`, 1 = at `to`. */
  alpha: number;
}

/** How far playback stays behind the newest frame, so the next frame is usually there in time. */
const LAG_TICKS = 1;
const MAX_FRAMES = 8;
/** A jump back, or forward by more than this, is a new or loaded game: start over. */
const RESET_GAP_TICKS = 20;
/** Longer gaps (pause, hidden tab) say nothing about the pace frames play at. */
const MAX_PACE_GAP_MS = 1000;
const PACE_SMOOTHING = 0.2;
/** Playback runs up to this many times the learned pace to catch up, and never backwards. */
const MAX_CATCH_UP = 3;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function createPlayback<T extends { tick: number }>() {
  let frames: { frame: T; at: number }[] = [];
  let tick = 0;
  let ticksPerMs = 0;
  let lastSampleAt = 0;

  function startOver(frame: T, at: number): void {
    frames = [{ frame, at }];
    tick = frame.tick;
    lastSampleAt = at;
  }

  function learnPace(newest: { frame: T; at: number }, frame: T, at: number): void {
    const gapMs = at - newest.at;
    if (gapMs <= 0 || gapMs > MAX_PACE_GAP_MS) return;
    const observed = (frame.tick - newest.frame.tick) / gapMs;
    ticksPerMs =
      ticksPerMs === 0 ? observed : ticksPerMs + (observed - ticksPerMs) * PACE_SMOOTHING;
  }

  return {
    push(frame: T, at: number): void {
      const newest = frames.at(-1);
      if (!newest || frame.tick < newest.frame.tick) {
        startOver(frame, at);
        return;
      }
      if (frame.tick === newest.frame.tick) {
        newest.frame = frame;
        return;
      }
      if (frame.tick - newest.frame.tick > RESET_GAP_TICKS) {
        startOver(frame, at);
        return;
      }
      learnPace(newest, frame, at);
      frames.push({ frame, at });
      if (frames.length > MAX_FRAMES) frames.shift();
    },

    sample(at: number): PlaybackSample<T> | null {
      const oldest = frames[0];
      const newest = frames.at(-1);
      if (!oldest || !newest) return null;
      const elapsedMs = Math.max(0, at - lastSampleAt);
      lastSampleAt = at;
      // Ahead of the target: slow down; behind it: speed up.
      const pace = clamp(1 + (newest.frame.tick - LAG_TICKS - tick) * 0.5, 0, MAX_CATCH_UP);
      tick = clamp(tick + elapsedMs * ticksPerMs * pace, oldest.frame.tick, newest.frame.tick);

      const toIndex = frames.findIndex((entry) => entry.frame.tick >= tick);
      const to = frames[toIndex] ?? newest;
      const from = frames[toIndex - 1] ?? to;
      frames = frames.slice(Math.max(0, toIndex - 1));
      const span = to.frame.tick - from.frame.tick;
      return {
        from: from.frame,
        to: to.frame,
        alpha: span > 0 ? (tick - from.frame.tick) / span : 0,
      };
    },
  };
}
