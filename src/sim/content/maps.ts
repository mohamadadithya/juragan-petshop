import type { ProductId } from './products';

export interface MapDefinition {
  /** One string per row. Legend: x void, # wall, . floor, D door, S shelf, C counter,
   *  K cashier spot behind a counter, Q queue slot, G warehouse, R break spot. */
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
    'x#............#xxxxxxxxx',
    'x#S....QCK#...#xxxxxxxxx',
    'x#.....QCK#...#xxxxxxxxx',
    'x#.....Q..#...#xxxxxxxxx',
    'x#.....Q..#RRR#xxxxxxxxx',
    'x####D#########xxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
  ],
  shelfProducts: ['cat-dry-food-1kg', 'cat-litter-10l', 'pet-snack', 'dog-dry-food-1kg', 'pet-toy'],
};
