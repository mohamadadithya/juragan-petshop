import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { ProductId, TileKind } from '../sim';
import type { WorldView } from '../worker/protocol';
import { drawBlock } from './blocks';
import { depthOf, diamond, isFrontWall, mix, project, shades, tileBox } from './iso';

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

const SHELF_HEIGHT = 16;
/** Height of one layer of stacked goods on a shelf. */
const LAYER_HEIGHT = 13;
/** Slot positions on a shelf's top, front row first, so a nearly empty shelf still reads. */
const SHELF_SLOTS = [0, 1].flatMap((layer) =>
  [0.62, 0.3].flatMap((row) => [0.22, 0.5, 0.78].map((column) => ({ layer, row, column }))),
);
export const GOODS_SLOTS = SHELF_SLOTS.length;

export interface Scenery {
  /** Everything that stands up, for the depth-sorted layer. */
  objects: Container[];
  /** Shapes that hide people standing behind them (for hover): walls, counters, shelf bodies
   *  and the packs on the shelves (only while visible). */
  occluders: (Graphics | Sprite)[];
  /** Item sprites per shelf, in fill order; the renderer shows as many as the stock allows. */
  goods: Map<ProductId, Sprite[]>;
}

/** A low gondola with slots for the product's packs; all packs start hidden. */
function shelf(
  x: number,
  y: number,
  product: Texture,
): { body: Graphics; goods: Sprite[]; root: Container } {
  const body = drawBlock(new Graphics(), tileBox(x, y, SHELF_HEIGHT, 0.08), SHELF);
  const root = new Container({ sortableChildren: true });
  root.addChild(body);
  const goods = SHELF_SLOTS.map(({ layer, row, column }) => {
    // Rows run along the tile's x axis, columns along its y axis, as seen in isometric view.
    const gridX = x + row;
    const gridY = y + column;
    const point = project(gridX, gridY);
    const sprite = new Sprite(product);
    sprite.anchor.set(0.5, 1);
    sprite.scale.set(0.85);
    sprite.position.set(point.x, point.y - SHELF_HEIGHT - layer * LAYER_HEIGHT);
    // Back slots first, the lower layer before the upper one.
    sprite.zIndex = 1 + layer * 10 + gridX + gridY;
    sprite.visible = false;
    root.addChild(sprite);
    return sprite;
  });
  return { body, goods, root };
}

/** Standing objects, each with its depth so people can walk in front of and behind them. */
export function createScenery(world: WorldView, products: Record<ProductId, Texture>): Scenery {
  const scenery: Scenery = { objects: [], occluders: [], goods: new Map() };
  const place = (object: Container, x: number, y: number) => {
    object.zIndex = depthOf(x + 0.5, y + 0.5);
    scenery.objects.push(object);
  };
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
    place(object, x, y);
    scenery.occluders.push(object);
  });
  for (const { productId, tile } of world.shelves) {
    const x = xOf(world, tile);
    const y = yOf(world, tile);
    const { body, goods, root } = shelf(x, y, products[productId]);
    place(root, x, y);
    scenery.occluders.push(body, ...goods);
    scenery.goods.set(productId, goods);
  }
  return scenery;
}
