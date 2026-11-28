import { describe, expect, it } from 'vitest';
import { applyCommands, createUiSnapshot, step, type GameState, type SimEvent } from '@/sim';
import { config } from '@/sim/config';
import { SHOP_MAP } from '@/sim/content/maps';
import { products } from '@/sim/content/products';
import { stages } from '@/sim/content/stages';
import { TICKS_PER_DAY } from '@/sim/core/time';
import { drawProfile } from '@/sim/systems/customers';
import { employeesOf } from '@/sim/systems/people';
import { isWalkable, parseLayout, TILE, tileIndex } from '@/sim/world/layout';
import { fillShelves, newGame } from './helpers';

const SHOP = stages[1];
const lockedIndexes = products.flatMap((product, index) =>
  product.stage === 'kiosk' ? [] : [index],
);

/** Meets the shop requirements with room to spare (reputation still moves at day end), and
 *  enough cash for the renovation. */
function readyForShop(state: GameState): void {
  state.cumulativeRevenue = SHOP.requires.cumulativeRevenue;
  state.reputation = SHOP.requires.reputation + 20;
  state.money = SHOP.renovationCost * 2;
}

const reasonOf = (state: GameState, command: Parameters<typeof applyCommands>[1][number]) =>
  applyCommands(state, [command]).find((event) => event.type === 'COMMAND_REJECTED');

function runDay(state: GameState): SimEvent[] {
  const events: SimEvent[] = [];
  const end = (Math.floor(state.tick / TICKS_PER_DAY) + 1) * TICKS_PER_DAY;
  while (state.tick < end) events.push(...step(state, []));
  return events;
}

describe('stages', () => {
  it('start as a kiosk with the shop products locked', () => {
    const state = newGame();
    expect(state.stage).toBe(0);
    expect(
      reasonOf(state, { type: 'BUY_STOCK', productId: 'wet-cat-food', packs: 1 }),
    ).toMatchObject({ reason: 'PRODUCT_LOCKED' });
    expect(createUiSnapshot(state).products.map((product) => product.productId)).toEqual(
      products.filter((product) => product.stage === 'kiosk').map((product) => product.id),
    );
  });

  it('customers only wish for unlocked products', () => {
    const state = newGame();
    for (let i = 0; i < 500; i++) {
      for (const index of drawProfile(state).wishlist) expect(lockedIndexes).not.toContain(index);
    }
  });

  it('count every sale towards the cumulative revenue', () => {
    const state = newGame();
    fillShelves(state, config.shelfCapacity);
    runDay(state);
    expect(state.cumulativeRevenue).toBeGreaterThan(0);
    expect(state.cumulativeRevenue).toBe(
      state.ledger.filter((entry) => entry.kind === 'SALE').reduce((sum, e) => sum + e.amount, 0),
    );
  });

  it('announce the next stage once, at the end of the day its requirements are met', () => {
    const state = newGame();
    runDay(state);
    readyForShop(state);
    const announced = (events: SimEvent[]) =>
      events.filter((event) => event.type === 'STAGE_AVAILABLE');
    expect(announced(runDay(state))).toEqual([{ type: 'STAGE_AVAILABLE', stage: 'shop' }]);
    readyForShop(state);
    expect(announced(runDay(state))).toEqual([]);
  });
});

describe('BUY_UPGRADE', () => {
  it('needs the requirements, the money and a closed shop', () => {
    const state = newGame();
    expect(reasonOf(state, { type: 'BUY_UPGRADE' })).toMatchObject({
      reason: 'REQUIREMENTS_NOT_MET',
    });
    readyForShop(state);
    state.money = SHOP.renovationCost - 1;
    expect(reasonOf(state, { type: 'BUY_UPGRADE' })).toMatchObject({
      reason: 'INSUFFICIENT_FUNDS',
    });
    state.money = SHOP.renovationCost;
    step(state, []);
    expect(reasonOf(state, { type: 'BUY_UPGRADE' })).toMatchObject({ reason: 'SHOP_OPEN' });
  });

  it('pays the renovation, opens the shop map and unlocks the new products', () => {
    const state = newGame();
    readyForShop(state);
    const money = state.money;
    const events = applyCommands(state, [{ type: 'BUY_UPGRADE' }]);
    expect(events).toContainEqual({ type: 'STAGE_UNLOCKED', stage: 'shop' });
    expect(state.stage).toBe(1);
    expect(state.money).toBe(money - SHOP.renovationCost);
    expect(state.ledger.at(-1)).toMatchObject({ kind: 'RENOVATION', amount: -SHOP.renovationCost });
    const shopLayout = parseLayout(SHOP_MAP);
    expect(state.layout.tiles).toEqual(shopLayout.tiles);
    expect(state.layout.version).toBe(2);
    expect(state.checkoutFreeAtTick).toHaveLength(state.layout.registers.length);
    expect(
      applyCommands(state, [{ type: 'BUY_STOCK', productId: 'wet-cat-food', packs: 1 }]),
    ).toEqual([]);
    expect(createUiSnapshot(state).products).toHaveLength(products.length);
    // The next stage (grooming) has its own, much higher requirements.
    expect(reasonOf(state, { type: 'BUY_UPGRADE' })).toMatchObject({
      reason: 'REQUIREMENTS_NOT_MET',
    });
  });

  it('puts staff on walkable tiles of the new map', () => {
    const state = newGame();
    applyCommands(
      state,
      state.candidates.slice(0, 2).map((candidate) => ({
        type: 'HIRE_STAFF' as const,
        candidateId: candidate.id,
      })),
    );
    readyForShop(state);
    applyCommands(state, [{ type: 'BUY_UPGRADE' }]);
    for (const employee of employeesOf(state)) {
      expect(isWalkable(state.layout, employee.path[employee.step] ?? -1)).toBe(true);
    }
  });
});

describe('PLACE_FURNITURE', () => {
  function shopState(): GameState {
    const state = newGame();
    readyForShop(state);
    applyCommands(state, [{ type: 'BUY_UPGRADE' }]);
    return state;
  }
  const move = (state: GameState, productId: string, x: number, y: number) =>
    reasonOf(state, {
      type: 'PLACE_FURNITURE',
      productId,
      tile: tileIndex(state.layout, x, y),
    });

  it('is locked before the shop stage', () => {
    const state = newGame();
    expect(move(state, 'pet-toy', 4, 8)).toMatchObject({ reason: 'LAYOUT_LOCKED' });
  });

  it('moves a shelf to a free floor tile and rebuilds the layout', () => {
    const state = shopState();
    const before = state.layout.shelves.find((shelf) => shelf.productId === 'pet-toy');
    expect(move(state, 'pet-toy', 4, 9)).toBeUndefined();
    const after = state.layout.shelves.find((shelf) => shelf.productId === 'pet-toy');
    expect(after?.tile).toBe(tileIndex(state.layout, 4, 9));
    expect(isWalkable(state.layout, before?.tile ?? -1)).toBe(true);
    expect(isWalkable(state.layout, after?.access ?? -1)).toBe(true);
    expect(state.layout.version).toBe(3);
  });

  it.each([
    { label: 'a wall', x: 1, y: 8, reason: 'INVALID_TILE' },
    { label: 'a queue slot', x: 7, y: 9, reason: 'INVALID_TILE' },
    { label: 'another shelf', x: 4, y: 5, reason: 'INVALID_TILE' },
    { label: 'outside the map', x: 30, y: 30, reason: 'INVALID_TILE' },
    { label: 'the back room (staff only)', x: 12, y: 8, reason: 'INVALID_TILE' },
    { label: 'the way to the back room', x: 10, y: 6, reason: 'INVALID_TILE' },
    { label: 'the shop floor next to the back room door', x: 9, y: 6, reason: 'PATH_BLOCKED' },
    { label: 'the tile inside the door', x: 5, y: 13, reason: 'PATH_BLOCKED' },
  ])('rejects $label ($reason)', ({ x, y, reason }) => {
    const state = shopState();
    const tiles = [...state.layout.tiles];
    expect(move(state, 'pet-toy', x, y)).toMatchObject({ reason });
    expect(state.layout.tiles).toEqual(tiles);
  });

  it('keeps every shelf access on plain floor, never on a queue slot', () => {
    const state = shopState();
    // (6,10) has a queue slot to its right; with (6,11) taken, that slot used to become the
    // access tile, so browsing customers stood in the line (review PR #10).
    expect(move(state, 'pet-toy', 6, 11)).toBeUndefined();
    expect(move(state, 'pet-snack', 6, 10)).toBeUndefined();
    const snack = state.layout.shelves.find((shelf) => shelf.productId === 'pet-snack');
    expect(snack?.access).toBe(tileIndex(state.layout, 5, 10));
    for (const shelf of state.layout.shelves) {
      expect(state.layout.tiles[shelf.access]).toBe(TILE.FLOOR);
    }
  });

  it('rejects unknown products and edits while the shop is open', () => {
    const state = shopState();
    expect(move(state, 'unknown', 4, 9)).toMatchObject({ reason: 'UNKNOWN_PRODUCT' });
    step(state, []);
    expect(move(state, 'pet-toy', 4, 9)).toMatchObject({ reason: 'SHOP_OPEN' });
  });
});
