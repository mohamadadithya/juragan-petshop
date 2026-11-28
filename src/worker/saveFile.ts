import { createUiSnapshot, drawCandidates, type GameState } from '../sim';
import { products } from '../sim/content/products';
import { services } from '../sim/content/services';
import { createRng, RNG_STREAMS } from '../sim/core/rng';
import { STARTING_MAP } from '../sim/content/maps';
import { parseLayout } from '../sim/world/layout';
import { SCHEMA_VERSION, type SaveFile, type SaveListing } from './protocol';

// The worker owns the save format: it encodes, decodes and migrates, so the main thread
// only stores strings and never parses a large save (PLAN section 4).

type VersionedSave = { schemaVersion: number; state: Record<string, unknown> } & Record<
  string,
  unknown
>;

/** Female first names used before schema version 6, to tell the gender of old staff. */
const LEGACY_FEMALE_FIRST_NAMES = [
  'Sari',
  'Dewi',
  'Rina',
  'Ayu',
  'Putri',
  'Wulan',
  'Indah',
  'Lestari',
  'Maya',
  'Nur',
  'Fitri',
  'Ratna',
  'Siti',
  'Tika',
  'Yuni',
  'Dian',
];

/** migrate_vN_to_vN1 functions, keyed by the version they upgrade from. */
const MIGRATIONS: Record<number, (save: VersionedSave) => VersionedSave> = {
  // Phase 3 added the tile map and customer agents.
  1: (save) => ({
    ...save,
    schemaVersion: 2,
    state: {
      ...save.state,
      layout: parseLayout(STARTING_MAP),
      customerMode: 'agents',
      customers: [],
      nextCustomerId: 1,
    },
  }),
  // The preparation step: orders placed before day 1 opens arrive on day 1, not day 2.
  2: (save) => ({
    ...save,
    schemaVersion: 3,
    state: {
      ...save.state,
      pendingOrders:
        save.tick === 0 && Array.isArray(save.state.pendingOrders)
          ? save.state.pendingOrders.map((order: Record<string, unknown>) => ({
              ...order,
              arrivalDay: 1,
            }))
          : save.state.pendingOrders,
    },
  }),
  // Phase 4: staff, jobs, the warehouse and a second register. The map grew a back room, so the
  // layout is rebuilt; customers still in the shop are dropped, their paths belong to the old map.
  3: (save) => {
    const { cashierFreeAtTick, ...state } = save.state;
    const layout = parseLayout(STARTING_MAP);
    const freeAt = typeof cashierFreeAtTick === 'number' ? cashierFreeAtTick : save.tick;
    // Customers still in the shop are dropped: their basket items go back on the shelf.
    const inventory: Record<string, unknown>[] = Array.isArray(state.inventory)
      ? state.inventory.map((stock: Record<string, unknown>) => ({ ...stock }))
      : [];
    const customers: { basket?: unknown }[] = Array.isArray(state.customers) ? state.customers : [];
    for (const { basket } of customers) {
      if (!Array.isArray(basket)) continue;
      for (const index of basket) {
        const stock = inventory[index];
        if (stock && typeof stock.shelf === 'number') stock.shelf += 1;
      }
    }
    const today = typeof state.today === 'object' && state.today !== null ? state.today : {};
    const migrated = {
      ...state,
      candidates: [],
      nextPersonNumber: 2,
      jobs: [],
      nextJobId: 1,
      inventory: inventory.map((stock) => ({ ...stock, warehouse: 0 })),
      checkoutFreeAtTick: layout.registers.map(() => freeAt),
      layout,
      customers: [],
      today: { ...today, wages: [] },
      // The next migration adds stages; the hiring list already depends on the stage.
      stage: 0,
    };
    // The hiring list comes from the save's own `people` stream, as in a new game.
    drawCandidates(migrated as unknown as GameState);
    return { ...save, schemaVersion: 4, state: migrated };
  },
  // Phase 5: progression stages and the shop products (locked until the shop stage).
  4: (save) => {
    const ledger: { kind?: unknown; amount?: unknown }[] = Array.isArray(save.state.ledger)
      ? save.state.ledger
      : [];
    const inventory: Record<string, unknown>[] = Array.isArray(save.state.inventory)
      ? save.state.inventory
      : [];
    const known = new Set(inventory.map((stock) => stock.productId));
    const added = products
      .filter((product) => !known.has(product.id))
      .map((product) => ({
        productId: product.id,
        shelf: 0,
        warehouse: 0,
        price: product.referencePrice,
      }));
    return {
      ...save,
      schemaVersion: 5,
      state: {
        ...save.state,
        stage: 0,
        // The ledger holds every sale, so the cumulative revenue is exact.
        cumulativeRevenue: ledger
          .filter((entry) => entry.kind === 'SALE' && typeof entry.amount === 'number')
          .reduce((sum, entry) => sum + Number(entry.amount), 0),
        announcedStage: 0,
        inventory: [...inventory, ...added],
        // Same tiles, but the back room became staff floor where no shelf may go.
        layout: parseLayout(STARTING_MAP),
      },
    };
  },
  // Names and sprites by gender: the owner was not asked before (male), staff and candidates get
  // the gender of their first name. Saves before this version only hold names from the old
  // lists, so the old female first names (frozen above) decide it.
  5: (save) => {
    const legacyFemale = new Set(LEGACY_FEMALE_FIRST_NAMES);
    const genderOf = (name: unknown) => {
      const first = typeof name === 'string' ? (name.split(' ')[0] ?? '') : '';
      return legacyFemale.has(first) ? 'female' : 'male';
    };
    const withGender = (person: Record<string, unknown>) => ({
      ...person,
      // A save that already knows the gender keeps it.
      gender: person.gender ?? (person.role === 'owner' ? 'male' : genderOf(person.name)),
    });
    const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value : []);
    return {
      ...save,
      schemaVersion: 6,
      state: {
        ...save.state,
        people: list(save.state.people).map(withGender),
        candidates: list(save.state.candidates).map(withGender),
      },
    };
  },
  // Grooming (Phase 5): its own RNG stream, service prices at their reference, no grooming
  // customers yet, the grooming stats in today's numbers, and a layout without grooming tables
  // (grooming was never open).
  6: (save) => {
    const objectOr = (value: unknown) => (typeof value === 'object' && value !== null ? value : {});
    const seed = typeof save.state.seed === 'number' ? save.state.seed : 0;
    return {
      ...save,
      schemaVersion: 7,
      state: {
        ...save.state,
        rng: {
          ...objectOr(save.state.rng),
          grooming: createRng(seed, RNG_STREAMS.indexOf('grooming')),
        },
        layout: { ...objectOr(save.state.layout), groomingTables: [], groomingWaitSpots: [] },
        servicePrices: services.map((service) => service.referencePrice),
        groomingCustomers: [],
        tableFreeAtTick: [],
        today: {
          ...objectOr(save.state.today),
          groomingArrived: 0,
          groomed: 0,
          groomingLeftAngry: 0,
        },
      },
    };
  },
};

function isVersionedSave(value: unknown): value is VersionedSave {
  if (typeof value !== 'object' || value === null) return false;
  const save = value as { schemaVersion?: unknown; state?: unknown };
  return (
    Number.isInteger(save.schemaVersion) && typeof save.state === 'object' && save.state !== null
  );
}

function migrate(save: VersionedSave): VersionedSave {
  if (save.schemaVersion > SCHEMA_VERSION) {
    throw new Error(`Save is from a newer game version (${save.schemaVersion})`);
  }
  let current = save;
  while (current.schemaVersion < SCHEMA_VERSION) {
    const upgrade = MIGRATIONS[current.schemaVersion];
    if (!upgrade) throw new Error(`No migration from schema version ${current.schemaVersion}`);
    current = upgrade(current);
  }
  return current;
}

function isSaveFile(save: VersionedSave): save is VersionedSave & SaveFile {
  return (
    typeof save.savedAt === 'number' &&
    typeof save.seed === 'number' &&
    typeof save.tick === 'number' &&
    typeof save.summary === 'object' &&
    save.summary !== null
  );
}

/** Serializes a game in the worker, so large states never block the main thread. */
export function encodeSave(
  state: GameState,
  savedAt: number,
): { file: string; listing: SaveListing } {
  const { shopName, ownerName, day, money } = createUiSnapshot(state);
  const summary = { shopName, ownerName, day, money };
  const file: SaveFile = {
    schemaVersion: SCHEMA_VERSION,
    savedAt,
    seed: state.seed,
    tick: state.tick,
    summary,
    state,
  };
  return { file: JSON.stringify(file), listing: { savedAt, ...summary } };
}

/** Parses and migrates a stored save; throws when it is not a usable save file. */
export function decodeSave(text: string): SaveFile {
  const parsed: unknown = JSON.parse(text);
  if (!isVersionedSave(parsed)) throw new Error('Not a save file');
  const save = migrate(parsed);
  if (!isSaveFile(save)) throw new Error('Save file is missing required fields');
  return save;
}
