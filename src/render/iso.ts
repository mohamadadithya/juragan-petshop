import type { TileKind } from '../sim';
import type { WorldView } from '../worker/protocol';

// Isometric projection (2:1) and other pure renderer maths, kept free of PixiJS so it can be
// unit-tested. The sim keeps its square grid; only the renderer projects it.

/** Ink colour for outlines and small details. */
export const INK = 0x2d2a26;

export const ISO_TILE = { width: 64, height: 32 } as const;

export interface Point {
  x: number;
  y: number;
}

/** Screen position of a grid corner; fractional grid coordinates are fine. */
export function project(gridX: number, gridY: number): Point {
  return {
    x: ((gridX - gridY) * ISO_TILE.width) / 2,
    y: ((gridX + gridY) * ISO_TILE.height) / 2,
  };
}

/** Grid position of a screen point on the ground: the inverse of `project`. */
export function unproject(point: Point): Point {
  const right = point.x / (ISO_TILE.width / 2);
  const down = point.y / (ISO_TILE.height / 2);
  return { x: (down + right) / 2, y: (down - right) / 2 };
}

/** The tile under a screen point on the ground, or -1 outside the world. */
export function tileAt(world: Pick<WorldView, 'width' | 'height'>, point: Point): number {
  const grid = unproject(point);
  const x = Math.floor(grid.x);
  const y = Math.floor(grid.y);
  if (x < 0 || y < 0 || x >= world.width || y >= world.height) return -1;
  return y * world.width + x;
}

/** Screen position of the centre of tile (x, y); agents stand here. */
export const tileCentre = (x: number, y: number) => project(x + 0.5, y + 0.5);

/** Depth for draw order: further down-right on screen is closer to the viewer. */
export const depthOf = (x: number, y: number) => x + y;

/** The tile's ground diamond, clockwise from the top corner. */
export function diamond(x: number, y: number, lift = 0): number[] {
  return [project(x, y), project(x + 1, y), project(x + 1, y + 1), project(x, y + 1)].flatMap(
    (point) => [point.x, point.y - lift],
  );
}

export interface BlockColors {
  top: number;
  left: number;
  right: number;
}

/** Mixes two RGB colours; `share` 0 = all `a`, 1 = all `b`. */
export function mix(a: number, b: number, share: number): number {
  const channel = (shift: number) =>
    Math.round(((a >> shift) & 0xff) * (1 - share) + ((b >> shift) & 0xff) * share);
  return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}

/** Three shades of one base colour: lit top, mid left face, dark right face. */
export function shades(base: number): BlockColors {
  return { top: base, left: mix(base, 0x000000, 0.18), right: mix(base, 0x000000, 0.34) };
}

/** A box on the grid: from (x0, y0) to (x1, y1), its bottom `base` px above the ground. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  height: number;
  base?: number;
}

/** A whole tile as a box, shrunk by `inset` (0-0.5) on every side. */
export const tileBox = (x: number, y: number, height: number, inset = 0): Box => ({
  x0: x + inset,
  y0: y + inset,
  x1: x + 1 - inset,
  y1: y + 1 - inset,
  height,
});

const isInside = (kind: TileKind) => kind !== 'VOID' && kind !== 'WALL';

export function kindAt(world: WorldView, x: number, y: number): TileKind {
  const outside = x < 0 || y < 0 || x >= world.width || y >= world.height;
  return outside ? 'VOID' : (world.tiles[y * world.width + x] ?? 'VOID');
}

/**
 * A wall between the viewer and the room (the room lies up-left of it on screen): drawn low
 * as a cut-away so people inside stay visible.
 */
export function isFrontWall(world: WorldView, x: number, y: number): boolean {
  return [kindAt(world, x, y - 1), kindAt(world, x - 1, y), kindAt(world, x - 1, y - 1)].some(
    isInside,
  );
}

export interface Span {
  start: number;
  size: number;
}

/**
 * Clamps a camera offset on one axis. `content` is in scaled pixels relative to the offset,
 * `visible` is the part of the screen the UI leaves free. Content smaller than the visible
 * area is centred in it; larger content may move until its edge is `slack` px past the
 * visible edge.
 */
export function clampAxis(offset: number, content: Span, visible: Span, slack: number): number {
  if (content.size <= visible.size) {
    return visible.start + (visible.size - content.size) / 2 - content.start;
  }
  const max = visible.start - content.start + slack;
  const min = visible.start + visible.size - (content.start + content.size) - slack;
  return Math.min(max, Math.max(min, offset));
}

/**
 * How many item sprites a shelf shows for its stock: none when empty, at least one while
 * anything is left, otherwise in proportion to the capacity.
 */
export function goodsShown(units: number, capacity: number, slots: number): number {
  if (units <= 0) return 0;
  return Math.min(slots, Math.max(1, Math.round((units / capacity) * slots)));
}
