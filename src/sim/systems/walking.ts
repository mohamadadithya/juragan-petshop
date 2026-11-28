import { itemAt } from '../core/array';
import type { Facing, Layout, Walker } from '../core/types';
import { tileX, tileY } from '../world/layout';
import { findPath } from '../world/pathfinding';

// Walking along grid paths, shared by customers and staff (PLAN section 7).

export const currentTile = (walker: Walker) => itemAt(walker.path, walker.step);
export const hasArrived = (walker: Walker) => walker.step === walker.path.length - 1;

/** A walker standing on `tile`, not moving. */
export const standingAt = (tile: number, facing: Facing): Walker => ({
  path: [tile],
  step: 0,
  progress: 0,
  facing,
});

export function walkTo(layout: Layout, walker: Walker, target: number): void {
  const from = currentTile(walker);
  const next = walker.path[walker.step + 1];
  // Mid-step: finish the step towards `next` first, so the agent never jumps back on screen.
  if (walker.progress > 0 && next !== undefined) {
    walker.path = [from, ...(findPath(layout, next, target) ?? [next])];
  } else {
    walker.path = [...(findPath(layout, from, target) ?? [from])];
    walker.progress = 0;
  }
  walker.step = 0;
}

function facingBetween(layout: Layout, from: number, to: number): Facing {
  const dx = tileX(layout, to) - tileX(layout, from);
  const dy = tileY(layout, to) - tileY(layout, from);
  if (dx > 0) return 'right';
  if (dx < 0) return 'left';
  return dy < 0 ? 'up' : 'down';
}

/** Moves along the path; returns true once the walker stands on its last tile. */
export function walk(layout: Layout, walker: Walker, tilesPerTick: number): boolean {
  if (hasArrived(walker)) return true;
  walker.progress += tilesPerTick;
  while (walker.progress >= 1 && !hasArrived(walker)) {
    const from = currentTile(walker);
    walker.step += 1;
    walker.progress -= 1;
    walker.facing = facingBetween(layout, from, currentTile(walker));
  }
  if (hasArrived(walker)) walker.progress = 0;
  return hasArrived(walker);
}

/** Grid position, fractional while walking between two tiles. */
export function positionOf(layout: Layout, walker: Walker): { x: number; y: number } {
  const from = currentTile(walker);
  const to = walker.path[walker.step + 1] ?? from;
  return {
    x: tileX(layout, from) + (tileX(layout, to) - tileX(layout, from)) * walker.progress,
    y: tileY(layout, from) + (tileY(layout, to) - tileY(layout, from)) * walker.progress,
  };
}
