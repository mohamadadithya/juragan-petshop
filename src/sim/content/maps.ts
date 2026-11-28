import type { ProductId } from './products';

export interface MapDefinition {
  /** One string per row. Legend: x void, # wall, . floor, D door, S shelf, C counter,
   *  K cashier spot behind a counter, Q queue slot, G warehouse, R break spot,
   *  , staff floor (the back room: walkable, but no shelves go there), T grooming table,
   *  b bench where grooming customers wait. */
  rows: string[];
  /** Product on each S tile, in reading order (left to right, top to bottom). */
  shelfProducts: ProductId[];
}

// PLAN section 7: 24 x 16 grid, the starting kiosk uses a 10 x 8 area. Phase 4 added a second
// register (row 8) and a back room with the warehouse and break spots, reached through the
// gap in the right wall; every tile the kiosk had before keeps its place.
export const STARTING_MAP: MapDefinition = {
  rows: [
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'x##############xxxxxxxxx',
    'x#S.S.S.S.#GGG#xxxxxxxxx',
    'x#........,,,,#xxxxxxxxx',
    'x#S....QCK#,,,#xxxxxxxxx',
    'x#.....QCK#,,,#xxxxxxxxx',
    'x#.....Q..#,,,#xxxxxxxxx',
    'x#.....Q..#RRR#xxxxxxxxx',
    'x####D#########xxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
  ],
  shelfProducts: ['cat-dry-food-1kg', 'cat-litter-10l', 'pet-snack', 'dog-dry-food-1kg', 'pet-toy'],
};

// The shop stage (PLAN section 6): the shop floor grows down to row 14 with shelves for the four
// new products, and the queue gets two more slots. The kiosk part keeps its tiles.
export const SHOP_MAP: MapDefinition = {
  rows: [
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'x##############xxxxxxxxx',
    'x#S.S.S.S.#GGG#xxxxxxxxx',
    'x#........,,,,#xxxxxxxxx',
    'x#S....QCK#,,,#xxxxxxxxx',
    'x#.....QCK#,,,#xxxxxxxxx',
    'x#S....Q..#,,,#xxxxxxxxx',
    'x#.....Q..#RRR#xxxxxxxxx',
    'x#S....Q..#####xxxxxxxxx',
    'x#.....Q..#xxxxxxxxxxxxx',
    'x#S.S.....#xxxxxxxxxxxxx',
    'x####D#####xxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
  ],
  shelfProducts: [
    'cat-dry-food-1kg',
    'cat-litter-10l',
    'pet-snack',
    'dog-dry-food-1kg',
    'pet-toy',
    'wet-cat-food',
    'pet-shampoo',
    'pet-vitamins',
    'collar-leash',
  ],
};

/** Tiles a renovation writes over the current layout, so shelves the player moved stay put. */
export interface MapPatch {
  /** Top-left tile of `rows` on the map. */
  x: number;
  y: number;
  rows: string[];
}

// The grooming stage (PLAN section 6): a room right of the shop floor, entered from (10,12), with
// two grooming tables and a bench where customers wait while their pet is groomed.
export const GROOMING_ROOM: MapPatch = {
  x: 10,
  y: 11,
  rows: ['#########', ',,T,,T,,#', '#,,,,,bb#', '#########'],
};
