import { describe, expect, it } from 'vitest';
import { applyCommands, createGame, hashState, step } from '@/sim';
import { STARTING_MAP } from '@/sim/content/maps';
import { TICKS_PER_DAY } from '@/sim/core/time';
import { parseLayout } from '@/sim/world/layout';
import { SCHEMA_VERSION } from '@/worker/protocol';
import { decodeSave, encodeSave } from '@/worker/saveFile';
import { bots } from '../balance/bots';
import { runGame } from '../balance/run';

describe('save files', () => {
  it('round-trips a 30-day game to an identical state hash', () => {
    const { state } = runGame({ seed: 11, days: 30, bot: bots.fair, customerMode: 'agents' });
    const { file: text, listing } = encodeSave(state, 1_700_000_000_000);
    const file = decodeSave(text);
    expect(hashState(file.state)).toBe(hashState(state));
    expect(file).toMatchObject({
      schemaVersion: SCHEMA_VERSION,
      savedAt: 1_700_000_000_000,
      seed: 11,
      tick: state.tick,
    });
    expect(listing).toEqual({
      savedAt: 1_700_000_000_000,
      shopName: 'Toko Bot',
      ownerName: 'Bot',
      day: 31,
      money: state.money,
    });
  });

  it('rejects text that is not a save file', () => {
    expect(() => decodeSave('not json')).toThrow();
    expect(() => decodeSave('{"hello":1}')).toThrow();
    expect(() =>
      decodeSave(JSON.stringify({ schemaVersion: SCHEMA_VERSION, savedAt: 1, seed: 1, tick: 1 })),
    ).toThrow();
  });

  it('rejects saves from a newer version of the game', () => {
    const { state } = runGame({ seed: 1, days: 1, bot: bots.fair });
    const file = JSON.parse(encodeSave(state, 0).file);
    file.schemaVersion = SCHEMA_VERSION + 1;
    expect(() => decodeSave(JSON.stringify(file))).toThrow(/newer/);
  });

  it('migrates a version 1 save (Phase 2, no map or agents) to the current version', () => {
    const { state } = runGame({ seed: 5, days: 3, bot: bots.fair });
    const v1 = JSON.parse(encodeSave(state, 0).file);
    const { layout, customerMode, customers, nextCustomerId, ...stateV1 } = v1.state;
    v1.schemaVersion = 1;
    v1.state = stateV1;
    expect([layout, customerMode, customers, nextCustomerId]).not.toContain(undefined);

    const file = decodeSave(JSON.stringify(v1));
    expect(file.schemaVersion).toBe(SCHEMA_VERSION);
    expect(file.state.layout).toEqual(parseLayout(STARTING_MAP));
    expect(file.state).toMatchObject({ customerMode: 'agents', customers: [], nextCustomerId: 1 });
    expect(file.state.money).toBe(state.money);
    for (let tick = 0; tick < TICKS_PER_DAY; tick++) step(file.state, []);
    expect(file.state.tick).toBe(state.tick + TICKS_PER_DAY);
  });

  it('migrates a version 3 save (Phase 3, no staff or warehouse) to the current version', () => {
    const { state } = runGame({ seed: 8, days: 2, bot: bots.fair, customerMode: 'agents' });
    const v3 = JSON.parse(encodeSave(state, 0).file);
    const {
      candidates,
      nextPersonNumber,
      jobs,
      nextJobId,
      checkoutFreeAtTick,
      // Version 3 had no stages either (added by the version 4 migration).
      stage,
      cumulativeRevenue,
      announcedStage,
      ...stateV3
    } = v3.state;
    expect([
      candidates,
      nextPersonNumber,
      jobs,
      nextJobId,
      checkoutFreeAtTick,
      stage,
      cumulativeRevenue,
      announcedStage,
    ]).not.toContain(undefined);
    v3.schemaVersion = 3;
    v3.state = {
      ...stateV3,
      cashierFreeAtTick: state.tick + 3,
      inventory: state.inventory.map(({ warehouse, ...stock }) => {
        expect(warehouse).toBeDefined();
        return stock;
      }),
      // A customer still in the shop: their basket items were already taken off the shelf.
      customers: [{ id: 99, basket: [0, 0, 2] }],
    };

    const file = decodeSave(JSON.stringify(v3));
    expect(file.schemaVersion).toBe(SCHEMA_VERSION);
    expect(file.state.layout).toEqual(parseLayout(STARTING_MAP));
    expect(file.state).toMatchObject({
      customers: [],
      jobs: [],
      nextJobId: 1,
      checkoutFreeAtTick: [state.tick + 3, state.tick + 3],
    });
    expect(file.state.inventory.every((stock) => stock.warehouse === 0)).toBe(true);
    // Dropped customers put their baskets back, so no stock disappears.
    const returned = [2, 0, 1, 0, 0];
    expect(file.state.inventory.map((stock) => stock.shelf)).toEqual(
      state.inventory.map((stock, index) => stock.shelf + (returned[index] ?? 0)),
    );
    expect(file.state.candidates).toHaveLength(6);
    expect(file.state.money).toBe(state.money);
    for (let tick = 0; tick < TICKS_PER_DAY; tick++) step(file.state, []);
    expect(file.state.tick).toBe(state.tick + TICKS_PER_DAY);
  });

  it('migrates a version 4 save (Phase 4, no stages) to the current version', () => {
    const { state } = runGame({ seed: 3, days: 3, bot: bots.fair });
    const v4 = JSON.parse(encodeSave(state, 0).file);
    const { stage, cumulativeRevenue, announcedStage, ...stateV4 } = v4.state;
    expect([stage, cumulativeRevenue, announcedStage]).not.toContain(undefined);
    v4.schemaVersion = 4;
    v4.state = { ...stateV4, inventory: state.inventory.slice(0, 5) };

    const file = decodeSave(JSON.stringify(v4));
    expect(file.schemaVersion).toBe(SCHEMA_VERSION);
    expect(file.state).toMatchObject({ stage: 0, announcedStage: 0 });
    expect(file.state.cumulativeRevenue).toBe(state.cumulativeRevenue);
    expect(file.state.inventory.map((stock) => stock.productId)).toEqual(
      state.inventory.map((stock) => stock.productId),
    );
    expect(hashState(file.state)).toBe(hashState(state));
  });

  it('migrates a version 5 save (no genders): owner male, staff by their first name', () => {
    const state = createGame({ seed: 2, ownerName: 'Sari', shopName: 'Toko Sari' });
    const v5 = JSON.parse(encodeSave(state, 0).file);
    v5.schemaVersion = 5;
    const strip = ({ gender, ...person }: Record<string, unknown>) => {
      expect(gender).toBeDefined();
      return person;
    };
    v5.state.people = [
      ...v5.state.people.map(strip),
      { ...strip(v5.state.candidates[0]), name: 'Dewi Santoso', role: 'cashier' },
      { ...strip(v5.state.candidates[1]), name: 'Wahyu Rahayu', role: 'stocker' },
    ];
    v5.state.candidates = v5.state.candidates.map(strip);

    const file = decodeSave(JSON.stringify(v5));
    expect(file.state.people.map((person) => person.gender)).toEqual(['male', 'female', 'male']);
    expect(file.state.candidates.every((candidate) => candidate.gender !== undefined)).toBe(true);
  });

  it('migrates a version 6 save (no grooming) to the current version', () => {
    const state = createGame({ seed: 6, ownerName: 'Sari', shopName: 'Toko Sari' });
    const v6 = JSON.parse(encodeSave(state, 0).file);
    const { servicePrices, groomingCustomers, tableFreeAtTick, ...stateV6 } = v6.state;
    const { grooming, ...rngV6 } = stateV6.rng;
    expect(grooming).toBeDefined();
    stateV6.rng = rngV6;
    expect([servicePrices, groomingCustomers, tableFreeAtTick]).not.toContain(undefined);
    const { groomingArrived, groomed, groomingLeftAngry, ...todayV6 } = stateV6.today;
    expect([groomingArrived, groomed, groomingLeftAngry]).not.toContain(undefined);
    const { groomingTables, groomingWaitSpots, ...layoutV6 } = stateV6.layout;
    expect([groomingTables, groomingWaitSpots]).not.toContain(undefined);
    v6.schemaVersion = 6;
    v6.state = { ...stateV6, today: todayV6, layout: layoutV6 };
    const migrated = decodeSave(JSON.stringify(v6)).state;
    expect(hashState(migrated)).toBe(hashState(state));
    // The migrated layout must work with the grooming systems (review PR #14).
    expect(() => step(migrated, [])).not.toThrow();
  });

  it('lets orders placed while preparing (saved at tick 0 by version 2) arrive on day 1', () => {
    const state = createGame({ seed: 4, ownerName: 'Sari', shopName: 'Toko Sari' });
    applyCommands(state, [{ type: 'BUY_STOCK', productId: 'pet-toy', packs: 1 }]);
    const v2 = JSON.parse(encodeSave(state, 0).file);
    v2.schemaVersion = 2;
    v2.state.pendingOrders[0].arrivalDay = 2;
    expect(decodeSave(JSON.stringify(v2)).state.pendingOrders[0]?.arrivalDay).toBe(1);
  });
});
