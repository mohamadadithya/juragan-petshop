import type { ProductId } from './products';

export interface MapDefinition {
  /** One string per row. Legend: x void, # wall, . floor, D door, S shelf, C counter,
   *  K cashier (owner), Q queue slot. */
  rows: string[];
  /** Product on each S tile, in reading order (left to right, top to bottom). */
  shelfProducts: ProductId[];
}

// PLAN section 7: 24 x 16 grid, the starting kiosk uses a 10 x 8 area.
export const STARTING_MAP: MapDefinition = {
  rows: [
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'x##########xxxxxxxxxxxxx',
    'x#S.S.S.S.#xxxxxxxxxxxxx',
    'x#........#xxxxxxxxxxxxx',
    'x#S....QCK#xxxxxxxxxxxxx',
    'x#.....Q..#xxxxxxxxxxxxx',
    'x#.....Q..#xxxxxxxxxxxxx',
    'x#.....Q..#xxxxxxxxxxxxx',
    'x####D#####xxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
    'xxxxxxxxxxxxxxxxxxxxxxxx',
  ],
  shelfProducts: ['cat-dry-food-1kg', 'cat-litter-10l', 'pet-snack', 'dog-dry-food-1kg', 'pet-toy'],
};
