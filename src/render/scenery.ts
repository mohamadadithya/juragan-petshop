import { Graphics } from 'pixi.js';
import type { ProductId, TileKind } from '../sim';
import type { WorldView } from '../worker/protocol';
import { drawBlock } from './blocks';
import { depthOf, diamond, isFrontWall, mix, shades, tileBox } from './iso';

// The static world in isometric style: a flat ground layer and standing objects
// (walls, shelves, counter) that are depth-sorted together with the people.

const GROUND: Record<TileKind, number> = {
  VOID: 0x9cc58a,
  FLOOR: 0xf3e7d3,
  WALL: 0xf3e7d3,
  DOOR: 0xa7d8d0,
  SHELF: 0xf3e7d3,
  COUNTER: 0xf3e7d3,
  CASHIER: 0xeadbc2,
  QUEUE: 0xe9d6b6,
};
const WALL = shades(0xb79a7a);
const WALL_HEIGHT = { back: 46, front: 10 };
const SHELF = shades(0x8a6a4a);
const COUNTER = shades(0x6f5843);
const PRODUCT_COLORS: Record<ProductId, number> = {
  'cat-dry-food-1kg': 0xe0873a,
  'cat-litter-10l': 0x7fb0cf,
  'pet-snack': 0xd16b8a,
  'dog-dry-food-1kg': 0xb07a45,
  'pet-toy': 0x72b356,
};

const xOf = (world: WorldView, tile: number) => tile % world.width;
const yOf = (world: WorldView, tile: number) => Math.floor(tile / world.width);

export function drawGround(world: WorldView): Graphics {
  const ground = new Graphics();
  world.tiles.forEach((kind, tile) => {
    const x = xOf(world, tile);
    const y = yOf(world, tile);
    // A soft checker keeps floors and grass readable at any zoom.
    const color = (x + y) % 2 === 0 ? GROUND[kind] : mix(GROUND[kind], 0x000000, 0.04);
    ground.poly(diamond(x, y)).fill(color);
  });
  return ground;
}

const SHELF_HEIGHT = 30;
const GOODS_SPOTS = [
  [0.16, 0.16],
  [0.52, 0.16],
  [0.16, 0.52],
  [0.52, 0.52],
] as const;

/** A shelf with four boxes of its product on top, coloured per product. */
function shelf(x: number, y: number, productId: ProductId): Graphics {
  const graphics = drawBlock(new Graphics(), tileBox(x, y, SHELF_HEIGHT, 0.08), SHELF);
  const goods = shades(PRODUCT_COLORS[productId]);
  for (const [dx, dy] of GOODS_SPOTS) {
    const box = { x0: x + dx, y0: y + dy, x1: x + dx + 0.3, y1: y + dy + 0.3 };
    drawBlock(graphics, { ...box, base: SHELF_HEIGHT, height: 9 }, goods);
  }
  return graphics;
}

/** Standing objects, each with its depth so people can walk in front of and behind them. */
export function createObjects(world: WorldView): Graphics[] {
  const objects: Graphics[] = [];
  world.tiles.forEach((kind, tile) => {
    const x = xOf(world, tile);
    const y = yOf(world, tile);
    let object: Graphics | null = null;
    if (kind === 'WALL') {
      const height = isFrontWall(world, x, y) ? WALL_HEIGHT.front : WALL_HEIGHT.back;
      object = drawBlock(new Graphics(), tileBox(x, y, height), WALL);
    }
    if (kind === 'COUNTER') object = drawBlock(new Graphics(), tileBox(x, y, 22, 0.04), COUNTER);
    if (!object) return;
    object.zIndex = depthOf(x + 0.5, y + 0.5);
    objects.push(object);
  });
  for (const { productId, tile } of world.shelves) {
    const x = xOf(world, tile);
    const y = yOf(world, tile);
    const object = shelf(x, y, productId);
    object.zIndex = depthOf(x + 0.5, y + 0.5);
    objects.push(object);
  }
  return objects;
}
