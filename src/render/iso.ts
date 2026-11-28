import { type Graphics } from 'pixi.js';

// Isometric projection (2:1). The sim keeps its square grid; only the renderer projects it.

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

const OUTLINE = { color: 0x2d2a26, width: 1, alpha: 0.25 };

/** Draws the three visible faces of an isometric box: left, right, then the lit top. */
export function drawBlock(graphics: Graphics, box: Box, colors: BlockColors): Graphics {
  const { x0, y0, x1, y1, height, base = 0 } = box;
  const top = base + height;
  const corner = (gx: number, gy: number, lift: number) => {
    const point = project(gx, gy);
    return [point.x, point.y - lift];
  };
  graphics
    .poly([
      ...corner(x0, y1, base),
      ...corner(x1, y1, base),
      ...corner(x1, y1, top),
      ...corner(x0, y1, top),
    ])
    .fill(colors.left)
    .stroke(OUTLINE);
  graphics
    .poly([
      ...corner(x1, y0, base),
      ...corner(x1, y1, base),
      ...corner(x1, y1, top),
      ...corner(x1, y0, top),
    ])
    .fill(colors.right)
    .stroke(OUTLINE);
  graphics
    .poly([
      ...corner(x0, y0, top),
      ...corner(x1, y0, top),
      ...corner(x1, y1, top),
      ...corner(x0, y1, top),
    ])
    .fill(colors.top)
    .stroke(OUTLINE);
  return graphics;
}
