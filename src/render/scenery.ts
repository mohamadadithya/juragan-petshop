import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import { id } from '../i18n/id';
import type { ProductId, TileKind } from '../sim';
import type { WorldView } from '../worker/protocol';
import { drawBlock } from './blocks';
import { depthOf, diamond, INK, isFrontWall, mix, project, shades, tileBox } from './iso';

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
  WAREHOUSE: 0xe0d6c6,
  STAFF_FLOOR: 0xe7ddcd,
  // A soft mat where staff rest.
  BREAK: 0xcfe3cf,
  TABLE: 0xe7ddcd,
  BENCH: 0xe7ddcd,
};
const WALL = shades(0xb79a7a);
const WALL_HEIGHT = { back: 46, front: 10 };
const SHELF = shades(0x8a6a4a);
const COUNTER = shades(0x6f5843);
const CRATES = shades(0xc89b5f);
const CRATE_HEIGHT = 30;
const GROOMING_TABLE = shades(0x9fb7c9);
export const GROOMING_TABLE_HEIGHT = 14;
const BENCH = shades(0xb08a5e);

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
const SIGN = { width: 60, height: 24, radius: 4, fill: 0xfffaf0, lift: 16 };
const EMPTY_STOCK_COLOR = 0xc0392b;

export interface Scenery {
  /** Everything that stands up, for the depth-sorted layer. */
  objects: Container[];
  /** Shapes that hide people standing behind them (for hover): walls, counters, shelf bodies
   *  and the packs on the shelves (only while visible). */
  occluders: (Graphics | Sprite)[];
  /** Item sprites per shelf, in fill order; the renderer shows as many as the stock allows. */
  goods: Map<ProductId, Sprite[]>;
  /** The stock line on each shelf's sign, updated from the UI snapshot. */
  stockLabels: Map<ProductId, Text>;
  /** Each shelf's body with its tile, for picking shelves by their visible block. */
  shelfBodies: { tile: number; body: Graphics }[];
}

/** Shows `units/capacity` on a shelf sign, in red when the shelf is empty. */
export function setStockLabel(label: Text, units: number, capacity: number): void {
  const text = id.world.shelfStock(units, capacity);
  if (label.text === text) return;
  label.text = text;
  label.style.fill = units === 0 ? EMPTY_STOCK_COLOR : INK;
}

/** A small sign with the product name and stock, hung on the shelf's front corner. */
function shelfSign(
  x: number,
  y: number,
  productId: ProductId,
  resolution: number,
): { sign: Container; stock: Text } {
  const corner = project(x + 1, y + 1);
  const sign = new Container();
  sign.position.set(corner.x, corner.y - SIGN.lift);
  // Above the packs on the shelf; people standing in front still cover it.
  sign.zIndex = 100;
  const board = new Graphics()
    .roundRect(-SIGN.width / 2, -SIGN.height / 2, SIGN.width, SIGN.height, SIGN.radius)
    .fill(SIGN.fill)
    .stroke({ color: INK, width: 1, alpha: 0.5 });
  const name = new Text({
    text: id.world.shelfNames[productId],
    style: { fontSize: 8, fontWeight: '600', fill: INK },
    resolution,
  });
  name.anchor.set(0.5, 1);
  name.y = 1;
  const stock = new Text({
    text: '',
    style: { fontSize: 9, fontWeight: '700', fill: INK },
    resolution,
  });
  stock.anchor.set(0.5, 0);
  stock.y = 1;
  sign.addChild(board, name, stock);
  return { sign, stock };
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
export function createScenery(
  world: WorldView,
  products: Record<ProductId, Texture>,
  textResolution: number,
): Scenery {
  const scenery: Scenery = {
    objects: [],
    occluders: [],
    goods: new Map(),
    stockLabels: new Map(),
    shelfBodies: [],
  };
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
    if (kind === 'WAREHOUSE') {
      object = drawBlock(new Graphics(), tileBox(x, y, CRATE_HEIGHT, 0.06), CRATES);
    }
    if (kind === 'TABLE') {
      object = drawBlock(
        new Graphics(),
        tileBox(x, y, GROOMING_TABLE_HEIGHT, 0.12),
        GROOMING_TABLE,
      );
    }
    if (kind === 'BENCH') {
      // Customers sit on the bench, so it never hides them.
      place(drawBlock(new Graphics(), tileBox(x, y, 6, 0.15), BENCH), x, y);
      return;
    }
    if (!object) return;
    place(object, x, y);
    scenery.occluders.push(object);
  });
  for (const { productId, tile } of world.shelves) {
    const x = xOf(world, tile);
    const y = yOf(world, tile);
    const { body, goods, root } = shelf(x, y, products[productId]);
    const { sign, stock } = shelfSign(x, y, productId, textResolution);
    root.addChild(sign);
    place(root, x, y);
    scenery.occluders.push(body, ...goods);
    scenery.goods.set(productId, goods);
    scenery.stockLabels.set(productId, stock);
    scenery.shelfBodies.push({ tile, body });
  }
  return scenery;
}
