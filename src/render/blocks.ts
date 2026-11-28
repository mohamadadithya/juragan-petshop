import type { Graphics } from 'pixi.js';
import { INK, project, type BlockColors, type Box } from './iso';

const OUTLINE = { color: INK, width: 1, alpha: 0.25 };

/** Draws the three visible faces of an isometric box: left, right, then the lit top. */
export function drawBlock(graphics: Graphics, box: Box, colors: BlockColors): Graphics {
  const { x0, y0, x1, y1, height, base = 0 } = box;
  const top = base + height;
  const corner = (gridX: number, gridY: number, lift: number) => {
    const point = project(gridX, gridY);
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
