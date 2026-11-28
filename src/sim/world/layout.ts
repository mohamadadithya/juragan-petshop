import type { MapDefinition } from '../content/maps';
import type { Layout } from '../core/types';

export const TILE = {
  VOID: 0,
  FLOOR: 1,
  WALL: 2,
  DOOR: 3,
  SHELF: 4,
  COUNTER: 5,
  CASHIER: 6,
  QUEUE: 7,
  WAREHOUSE: 8,
  BREAK: 9,
} as const;

export type TileKind = keyof typeof TILE;

const KIND_BY_CODE = Object.fromEntries(
  Object.entries(TILE).map(([kind, code]) => [code, kind as TileKind]),
) as Record<number, TileKind>;

/** Tiles as names, for code outside the sim that must not depend on the numeric codes. */
export function tileKinds(layout: Layout): TileKind[] {
  return layout.tiles.map((code) => KIND_BY_CODE[code] ?? 'VOID');
}

const TILE_BY_CHAR: Record<string, number> = {
  x: TILE.VOID,
  '.': TILE.FLOOR,
  '#': TILE.WALL,
  D: TILE.DOOR,
  S: TILE.SHELF,
  C: TILE.COUNTER,
  K: TILE.CASHIER,
  Q: TILE.QUEUE,
  G: TILE.WAREHOUSE,
  R: TILE.BREAK,
};

const WALKABLE: ReadonlySet<number> = new Set([
  TILE.FLOOR,
  TILE.DOOR,
  TILE.QUEUE,
  TILE.CASHIER,
  TILE.BREAK,
]);

export const tileIndex = (layout: Pick<Layout, 'width'>, x: number, y: number) =>
  y * layout.width + x;
export const tileX = (layout: Pick<Layout, 'width'>, tile: number) => tile % layout.width;
export const tileY = (layout: Pick<Layout, 'width'>, tile: number) =>
  Math.floor(tile / layout.width);

export function isWalkable(layout: Layout, tile: number): boolean {
  return WALKABLE.has(layout.tiles[tile] ?? TILE.VOID);
}

/** Orthogonal neighbours that exist on the grid, in a fixed order: down, right, left, up. */
export function neighbours(layout: Layout, tile: number): number[] {
  const x = tileX(layout, tile);
  const y = tileY(layout, tile);
  const candidates: [number, number][] = [
    [x, y + 1],
    [x + 1, y],
    [x - 1, y],
    [x, y - 1],
  ];
  return candidates
    .filter(([cx, cy]) => cx >= 0 && cy >= 0 && cx < layout.width && cy < layout.height)
    .map(([cx, cy]) => tileIndex(layout, cx, cy));
}

function queueInOrder(layout: Layout, counter: number): number[] {
  const isQueue = (tile: number) => layout.tiles[tile] === TILE.QUEUE;
  const queue: number[] = [];
  let next = neighbours(layout, counter).find(isQueue);
  while (next !== undefined) {
    queue.push(next);
    next = neighbours(layout, next).find((tile) => isQueue(tile) && !queue.includes(tile));
  }
  return queue;
}

const tilesOf = (tiles: readonly number[], code: number) =>
  tiles.flatMap((tile, index) => (tile === code ? [index] : []));

function walkableNeighbour(layout: Layout, tile: number): number | undefined {
  return neighbours(layout, tile).find((neighbour) => isWalkable(layout, neighbour));
}

/** Each counter with the cashier spot behind it and the queue tile in front of it. */
function registersOf(layout: Layout): Layout['registers'] {
  return tilesOf(layout.tiles, TILE.COUNTER).map((counter) => {
    const around = neighbours(layout, counter);
    const cashier = around.find((tile) => layout.tiles[tile] === TILE.CASHIER);
    const service = around.find((tile) => layout.tiles[tile] === TILE.QUEUE);
    if (cashier === undefined || service === undefined) {
      throw new Error(`Counter at tile ${counter} needs a cashier spot and a queue tile`);
    }
    return { counter, cashier, service };
  });
}

/** Turns a map definition into a layout with its points of interest. Missing points are -1. */
export function parseLayout(map: MapDefinition): Layout {
  const height = map.rows.length;
  const width = map.rows[0]?.length ?? 0;
  const chars = map.rows.join('');
  if (map.rows.some((row) => row.length !== width)) throw new Error('Map rows differ in length');

  const tiles = [...chars].map((char) => {
    const tile = TILE_BY_CHAR[char];
    if (tile === undefined) throw new Error(`Unknown map character "${char}"`);
    return tile;
  });
  const layout: Layout = {
    version: 1,
    width,
    height,
    tiles,
    shelves: [],
    door: tiles.indexOf(TILE.DOOR),
    registers: [],
    queue: [],
    warehouse: -1,
    breakSpots: tilesOf(tiles, TILE.BREAK),
  };

  const shelfTiles = tilesOf(tiles, TILE.SHELF);
  if (shelfTiles.length !== map.shelfProducts.length) {
    throw new Error('Every shelf tile needs exactly one product');
  }
  // Stock is kept per product, so each product may have only one shelf.
  if (new Set(map.shelfProducts).size !== map.shelfProducts.length) {
    throw new Error('Each product may appear on a shelf only once');
  }
  layout.shelves = shelfTiles.map((tile, index) => {
    const access = walkableNeighbour(layout, tile);
    const productId = map.shelfProducts[index];
    if (access === undefined || productId === undefined) {
      throw new Error(`Shelf at tile ${tile} has no walkable access tile`);
    }
    return { productId, tile, access };
  });
  layout.registers = registersOf(layout);
  const firstCounter = layout.registers[0]?.counter;
  if (firstCounter !== undefined) layout.queue = queueInOrder(layout, firstCounter);
  const warehouseTile = tiles.indexOf(TILE.WAREHOUSE);
  if (warehouseTile >= 0) layout.warehouse = walkableNeighbour(layout, warehouseTile) ?? -1;
  return layout;
}

/** Where people stand to use the shelf of `productId`. */
export function shelfAccess(layout: Layout, productId: string): number {
  const shelf = layout.shelves.find((item) => item.productId === productId);
  if (!shelf) throw new Error(`No shelf for ${productId}`);
  return shelf.access;
}
