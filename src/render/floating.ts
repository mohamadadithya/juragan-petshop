import type { Point } from './iso';

// Where a floating text (e.g. "+Rp 25.000") starts, kept pure so it can be unit-tested.

const STACK = {
  /** A new text starts this far above a text still rising close by. */
  gap: 16,
  /** Texts count as close within this distance on screen. */
  width: 48,
  height: 48,
  /** At most this many texts high, so a busy register does not grow a tall column. */
  maxHeight: 3,
};

/** The start height of a text over `head`: stacked above close texts still rising, capped. */
export function floatingTextStart(rising: readonly Point[], head: Point): number {
  let y = head.y;
  for (const item of rising) {
    if (Math.abs(item.x - head.x) > STACK.width || Math.abs(item.y - head.y) > STACK.height) {
      continue;
    }
    y = Math.min(y, item.y - STACK.gap);
  }
  return Math.max(y, head.y - STACK.maxHeight * STACK.gap);
}
