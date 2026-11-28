import { describe, expect, it } from 'vitest';
import { products } from '@/sim/content/products';
import { SHOP_MAP, STARTING_MAP } from '@/sim/content/maps';
import {
  isFullyConnected,
  isWalkable,
  parseLayout,
  tileIndex,
  tileX,
  tileY,
} from '@/sim/world/layout';
import { findPath } from '@/sim/world/pathfinding';

const layout = parseLayout(STARTING_MAP);

const isNeighbour = (a: number, b: number) =>
  Math.abs(tileX(layout, a) - tileX(layout, b)) + Math.abs(tileY(layout, a) - tileY(layout, b)) ===
  1;

describe('starting map', () => {
  it('is 24 x 16 tiles with layout version 1', () => {
    expect(layout.width).toBe(24);
    expect(layout.height).toBe(16);
    expect(layout.tiles).toHaveLength(24 * 16);
    expect(layout.version).toBe(1);
  });

  it('has one shelf per kiosk product, each with a walkable access tile next to it', () => {
    expect(layout.shelves.map((shelf) => shelf.productId)).toEqual(
      products.filter((product) => product.stage === 'kiosk').map((product) => product.id),
    );
    for (const shelf of layout.shelves) {
      expect(isWalkable(layout, shelf.tile)).toBe(false);
      expect(isWalkable(layout, shelf.access)).toBe(true);
      expect(isNeighbour(shelf.tile, shelf.access)).toBe(true);
    }
  });

  it('has a walkable door and a queue that starts at the first register', () => {
    expect(isWalkable(layout, layout.door)).toBe(true);
    expect(layout.queue.length).toBeGreaterThanOrEqual(4);
    expect(layout.queue.every((tile) => isWalkable(layout, tile))).toBe(true);
    expect(
      layout.queue.slice(1).every((tile, index) => isNeighbour(tile, layout.queue[index] ?? -1)),
    ).toBe(true);
    expect(layout.queue[0]).toBe(layout.registers[0]?.service);
  });

  it('has two registers, each with a cashier spot behind and a queue tile in front', () => {
    expect(layout.registers).toHaveLength(2);
    for (const { counter, cashier, service } of layout.registers) {
      expect(isWalkable(layout, counter)).toBe(false);
      expect(isWalkable(layout, cashier)).toBe(true);
      expect(isNeighbour(counter, cashier)).toBe(true);
      expect(isNeighbour(counter, service)).toBe(true);
      expect(layout.queue).toContain(service);
    }
  });

  it('has a back room with a warehouse and break spots that staff can reach', () => {
    expect(isWalkable(layout, layout.warehouse)).toBe(true);
    expect(layout.breakSpots.length).toBeGreaterThan(0);
    const staffSpots = [
      ...layout.breakSpots,
      ...layout.registers.map((register) => register.cashier),
      ...layout.shelves.map((shelf) => shelf.access),
    ];
    for (const target of staffSpots) {
      expect(findPath(layout, layout.warehouse, target)).not.toBeNull();
    }
  });

  it('connects the door to every shelf and to the whole queue', () => {
    for (const target of [...layout.shelves.map((shelf) => shelf.access), ...layout.queue]) {
      expect(findPath(layout, layout.door, target)).not.toBeNull();
    }
  });
});

describe('shop map', () => {
  const shop = parseLayout(SHOP_MAP);

  it('has the same size, a shelf for every product and everything reachable from the door', () => {
    expect([shop.width, shop.height]).toEqual([layout.width, layout.height]);
    expect(shop.shelves.map((shelf) => shelf.productId).sort()).toEqual(
      products.map((product) => product.id).sort(),
    );
    expect(shop.registers).toHaveLength(2);
    expect(shop.queue.length).toBeGreaterThan(layout.queue.length);
    expect(isFullyConnected(shop)).toBe(true);
  });
});

describe('parseLayout', () => {
  it('rejects two shelves for one product (stock is kept per product)', () => {
    expect(() => parseLayout({ rows: ['S.S'], shelfProducts: ['pet-toy', 'pet-toy'] })).toThrow(
      /once/,
    );
  });
});

describe('findPath', () => {
  const open = parseLayout({ rows: ['.....', '.###.', '.....'], shelfProducts: [] });

  it('returns a shortest path of neighbouring walkable tiles, start and end included', () => {
    const path = findPath(open, tileIndex(open, 0, 0), tileIndex(open, 4, 2));
    expect(path).not.toBeNull();
    expect(path?.[0]).toBe(tileIndex(open, 0, 0));
    expect(path?.at(-1)).toBe(tileIndex(open, 4, 2));
    expect(path).toHaveLength(7);
    path?.slice(1).forEach((tile, index) => {
      expect(
        Math.abs(tileX(open, tile) - tileX(open, path[index] ?? -1)) +
          Math.abs(tileY(open, tile) - tileY(open, path[index] ?? -1)),
      ).toBe(1);
      expect(isWalkable(open, tile)).toBe(true);
    });
  });

  it('returns null when the target cannot be reached', () => {
    const walled = parseLayout({ rows: ['.#.', '.#.', '.#.'], shelfProducts: [] });
    expect(findPath(walled, tileIndex(walled, 0, 0), tileIndex(walled, 2, 0))).toBeNull();
  });

  it('returns the same cached path for the same layout and recomputes for a new layout', () => {
    const from = tileIndex(open, 0, 0);
    const to = tileIndex(open, 4, 2);
    expect(findPath(open, from, to)).toBe(findPath(open, from, to));
    const edited = parseLayout({ rows: ['.....', '.###.', '.....'], shelfProducts: [] });
    expect(findPath(edited, from, to)).not.toBe(findPath(open, from, to));
  });
});
