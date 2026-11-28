import type { MapDefinition, MapPatch } from '../content/maps';
import { itemAt } from '../core/array';
import type { Layout, ShelfPoint } from '../core/types';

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
  STAFF_FLOOR: 10,
  TABLE: 11,
  BENCH: 12,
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
  ',': TILE.STAFF_FLOOR,
  T: TILE.TABLE,
  b: TILE.BENCH,
};

const WALKABLE: ReadonlySet<number> = new Set([
  TILE.FLOOR,
  TILE.DOOR,
  TILE.QUEUE,
  TILE.CASHIER,
  TILE.BREAK,
  TILE.STAFF_FLOOR,
  TILE.BENCH,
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

/** Where customers stand to browse a shelf: plain floor only, never a queue slot or the door. */
function shelfAccessTile(layout: Layout, shelf: number): number | undefined {
  return neighbours(layout, shelf).find((neighbour) => layout.tiles[neighbour] === TILE.FLOOR);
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

export interface ShelfPlacement {
  tile: number;
  productId: ShelfPoint['productId'];
}

/** A layout with its points of interest, from tile codes and the product on each shelf tile.
 *  Missing points are -1. */
export function buildLayout(
  width: number,
  height: number,
  tiles: number[],
  placements: readonly ShelfPlacement[],
  version: number,
): Layout {
  const layout: Layout = {
    version,
    width,
    height,
    tiles,
    shelves: [],
    door: tiles.indexOf(TILE.DOOR),
    registers: [],
    queue: [],
    warehouse: -1,
    breakSpots: tilesOf(tiles, TILE.BREAK),
    groomingTables: [],
    groomingWaitSpots: tilesOf(tiles, TILE.BENCH),
  };
  // Stock is kept per product, so each product may have only one shelf.
  const productIds = placements.map((placement) => placement.productId);
  if (new Set(productIds).size !== productIds.length) {
    throw new Error('Each product may appear on a shelf only once');
  }
  layout.shelves = [...placements]
    .sort((a, b) => a.tile - b.tile)
    .map(({ tile, productId }) => {
      const access = shelfAccessTile(layout, tile);
      if (access === undefined) throw new Error(`Shelf at tile ${tile} has no floor next to it`);
      return { productId, tile, access };
    });
  layout.registers = registersOf(layout);
  const firstCounter = layout.registers[0]?.counter;
  if (firstCounter !== undefined) layout.queue = queueInOrder(layout, firstCounter);
  const warehouseTile = tiles.indexOf(TILE.WAREHOUSE);
  if (warehouseTile >= 0) layout.warehouse = walkableNeighbour(layout, warehouseTile) ?? -1;
  layout.groomingTables = tilesOf(tiles, TILE.TABLE).map((tile) => {
    const access = walkableNeighbour(layout, tile);
    if (access === undefined) throw new Error(`Grooming table at ${tile} has no access tile`);
    return { tile, access };
  });
  return layout;
}

/** The layout with a renovation's tiles written over it; shelves keep their places. */
export function patchLayout(layout: Layout, patch: MapPatch): Layout {
  const tiles = [...layout.tiles];
  patch.rows.forEach((row, dy) => {
    [...row].forEach((char, dx) => {
      const code = TILE_BY_CHAR[char];
      if (code === undefined) throw new Error(`Unknown map character "${char}"`);
      tiles[tileIndex(layout, patch.x + dx, patch.y + dy)] = code;
    });
  });
  const placements = layout.shelves.map(({ tile, productId }) => ({ tile, productId }));
  return buildLayout(layout.width, layout.height, tiles, placements, layout.version + 1);
}

/** Turns a map definition into a layout with its points of interest. Missing points are -1. */
export function parseLayout(map: MapDefinition, version = 1): Layout {
  const height = map.rows.length;
  const width = map.rows[0]?.length ?? 0;
  if (map.rows.some((row) => row.length !== width)) throw new Error('Map rows differ in length');
  const tiles = [...map.rows.join('')].map((char) => {
    const tile = TILE_BY_CHAR[char];
    if (tile === undefined) throw new Error(`Unknown map character "${char}"`);
    return tile;
  });
  const shelfTiles = tilesOf(tiles, TILE.SHELF);
  if (shelfTiles.length !== map.shelfProducts.length) {
    throw new Error('Every shelf tile needs exactly one product');
  }
  const placements = shelfTiles.map((tile, index) => ({
    tile,
    productId: itemAt(map.shelfProducts, index),
  }));
  return buildLayout(width, height, tiles, placements, version);
}

/** Every place people must reach: shelves, queue, registers, warehouse and break spots. */
function pointsOfInterest(layout: Layout): number[] {
  return [
    ...layout.shelves.map((shelf) => shelf.access),
    ...layout.queue,
    ...layout.registers.flatMap((register) => [register.cashier, register.service]),
    ...(layout.warehouse >= 0 ? [layout.warehouse] : []),
    ...layout.breakSpots,
    ...layout.groomingTables.map((table) => table.access),
    ...layout.groomingWaitSpots,
  ];
}

/** True when every point of interest can be walked to from the door. */
export function isFullyConnected(layout: Layout): boolean {
  const reached = new Set([layout.door]);
  const open = [layout.door];
  for (let tile = open.pop(); tile !== undefined; tile = open.pop()) {
    for (const next of neighbours(layout, tile)) {
      if (reached.has(next) || !isWalkable(layout, next)) continue;
      reached.add(next);
      open.push(next);
    }
  }
  return pointsOfInterest(layout).every((tile) => reached.has(tile));
}

export type ShelfMoveRejection = 'INVALID_TILE' | 'PATH_BLOCKED';

/**
 * The layout with the shelf of `productId` moved onto `target`, a free floor tile. Rejected when
 * the shelf would have no access tile, or anyone could no longer reach a point of interest.
 */
export function moveShelf(
  layout: Layout,
  productId: string,
  target: number,
): Layout | ShelfMoveRejection {
  const shelf = layout.shelves.find((item) => item.productId === productId);
  if (!shelf || layout.tiles[target] !== TILE.FLOOR) return 'INVALID_TILE';
  const tiles = [...layout.tiles];
  tiles[shelf.tile] = TILE.FLOOR;
  tiles[target] = TILE.SHELF;
  const placements = layout.shelves.map((item) => ({
    tile: item === shelf ? target : item.tile,
    productId: item.productId,
  }));
  // Every shelf, also one whose only access tile the moved shelf now covers, needs access.
  const probe: Layout = { ...layout, tiles };
  if (placements.some((item) => shelfAccessTile(probe, item.tile) === undefined)) {
    return 'PATH_BLOCKED';
  }
  const moved = buildLayout(layout.width, layout.height, tiles, placements, layout.version + 1);
  return isFullyConnected(moved) ? moved : 'PATH_BLOCKED';
}

/** Where people stand to use the shelf of `productId`. */
export function shelfAccess(layout: Layout, productId: string): number {
  const shelf = layout.shelves.find((item) => item.productId === productId);
  if (!shelf) throw new Error(`No shelf for ${productId}`);
  return shelf.access;
}
