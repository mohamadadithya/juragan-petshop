import type { Layout } from '../core/types';
import { isWalkable, neighbours, tileX, tileY } from './layout';

// PLAN section 7: paths are cached per layout. A new tiles array (layout edit, loaded save)
// starts a fresh cache, so the cache can never serve a path for a different layout.
const pathCache = new WeakMap<readonly number[], Map<string, readonly number[] | null>>();

const distance = (layout: Layout, a: number, b: number) =>
  Math.abs(tileX(layout, a) - tileX(layout, b)) + Math.abs(tileY(layout, a) - tileY(layout, b));

/** A* over 4-way neighbours with a Manhattan heuristic. Ties break on tile index for determinism. */
function search(layout: Layout, from: number, to: number): number[] | null {
  const cameFrom = new Map<number, number>();
  const costSoFar = new Map<number, number>([[from, 0]]);
  const open = new Set([from]);
  const score = (tile: number) => (costSoFar.get(tile) ?? Infinity) + distance(layout, tile, to);

  while (open.size > 0) {
    let current = -1;
    for (const tile of open) {
      if (
        current < 0 ||
        score(tile) < score(current) ||
        (score(tile) === score(current) && tile < current)
      ) {
        current = tile;
      }
    }
    if (current === to) {
      const path = [to];
      while (path[0] !== from) path.unshift(cameFrom.get(path[0] ?? from) ?? from);
      return path;
    }
    open.delete(current);
    const nextCost = (costSoFar.get(current) ?? 0) + 1;
    for (const neighbour of neighbours(layout, current)) {
      if (!isWalkable(layout, neighbour)) continue;
      if (nextCost >= (costSoFar.get(neighbour) ?? Infinity)) continue;
      cameFrom.set(neighbour, current);
      costSoFar.set(neighbour, nextCost);
      open.add(neighbour);
    }
  }
  return null;
}

/** Shortest walkable path from `from` to `to`, both included; null when unreachable. */
export function findPath(layout: Layout, from: number, to: number): readonly number[] | null {
  let cache = pathCache.get(layout.tiles);
  if (!cache) {
    cache = new Map();
    pathCache.set(layout.tiles, cache);
  }
  const key = `${from}:${to}`;
  if (!cache.has(key)) cache.set(key, search(layout, from, to));
  return cache.get(key) ?? null;
}
