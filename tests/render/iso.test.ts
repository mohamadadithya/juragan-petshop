import { describe, expect, it } from 'vitest';
import {
  clampAxis,
  depthOf,
  goodsShown,
  isFrontWall,
  mix,
  project,
  shades,
  tileAt,
  tileCentre,
  unproject,
} from '@/render/iso';
import type { WorldView } from '@/worker/protocol';

describe('picking a tile', () => {
  it('unprojects screen points back onto the grid', () => {
    for (const [x, y] of [
      [0, 0],
      [3, 5],
      [2.5, 0.25],
    ] as const) {
      expect(unproject(project(x, y)).x).toBeCloseTo(x);
      expect(unproject(project(x, y)).y).toBeCloseTo(y);
    }
  });

  it('finds the tile under a point, and -1 outside the world', () => {
    const world = { width: 24, height: 16 };
    expect(tileAt(world, tileCentre(3, 5))).toBe(5 * 24 + 3);
    expect(tileAt(world, project(-1, 0))).toBe(-1);
    expect(tileAt(world, tileCentre(23, 15))).toBe(15 * 24 + 23);
    expect(tileAt(world, tileCentre(24, 0))).toBe(-1);
  });
});

describe('isometric projection', () => {
  it('maps grid corners to a 2:1 diamond grid', () => {
    expect(project(0, 0)).toEqual({ x: 0, y: 0 });
    expect(project(1, 0)).toEqual({ x: 32, y: 16 });
    expect(project(0, 1)).toEqual({ x: -32, y: 16 });
    expect(tileCentre(0, 0)).toEqual({ x: 0, y: 16 });
  });

  it('draws things further down-right later (closer to the viewer)', () => {
    expect(depthOf(2, 3)).toBeGreaterThan(depthOf(2, 2));
    expect(depthOf(3, 2)).toBe(depthOf(2, 3));
  });
});

describe('colours', () => {
  it('mixes two colours channel by channel', () => {
    expect(mix(0x102030, 0xffffff, 0)).toBe(0x102030);
    expect(mix(0x102030, 0xffffff, 1)).toBe(0xffffff);
    expect(mix(0x000000, 0xffffff, 0.5)).toBe(0x808080);
  });

  it('shades a block: lit top, darker left, darkest right', () => {
    const { top, left, right } = shades(0xb79a7a);
    expect(top).toBe(0xb79a7a);
    expect(left & 0xff).toBeLessThan(top & 0xff);
    expect(right & 0xff).toBeLessThan(left & 0xff);
  });
});

describe('cut-away walls', () => {
  // A room of 2 x 1 floor tiles inside walls.
  const world: WorldView = {
    width: 4,
    height: 3,
    tiles: [
      'WALL',
      'WALL',
      'WALL',
      'WALL',
      'WALL',
      'FLOOR',
      'FLOOR',
      'WALL',
      'WALL',
      'WALL',
      'WALL',
      'WALL',
    ],
    shelves: [],
  };

  it('keeps back walls tall and lowers walls between the viewer and the room', () => {
    expect(isFrontWall(world, 0, 0)).toBe(false);
    expect(isFrontWall(world, 3, 0)).toBe(false);
    expect(isFrontWall(world, 1, 2)).toBe(true);
    expect(isFrontWall(world, 3, 1)).toBe(true);
    // The front corner only touches the room diagonally.
    expect(isFrontWall(world, 3, 2)).toBe(true);
  });
});

describe('clampAxis (camera)', () => {
  it('centres content that fits inside the visible area', () => {
    // Content 100 px wide starting at 0; visible area from 200 to 600.
    expect(clampAxis(0, { start: 0, size: 100 }, { start: 200, size: 400 }, 0)).toBe(350);
  });

  it('keeps larger content covering the visible area, with some slack', () => {
    const content = { start: 0, size: 1000 };
    const visible = { start: 100, size: 400 };
    expect(clampAxis(500, content, visible, 20)).toBe(120);
    expect(clampAxis(-2000, content, visible, 20)).toBe(-520);
    expect(clampAxis(-200, content, visible, 20)).toBe(-200);
  });
});

describe('goodsShown (shelf stock on screen)', () => {
  it('shows nothing on an empty shelf and at least one item while anything is left', () => {
    expect(goodsShown(0, 50, 12)).toBe(0);
    expect(goodsShown(1, 50, 12)).toBe(1);
  });

  it('scales with the stock and never exceeds the slots', () => {
    expect(goodsShown(25, 50, 12)).toBe(6);
    expect(goodsShown(50, 50, 12)).toBe(12);
    expect(goodsShown(80, 50, 12)).toBe(12);
  });
});
