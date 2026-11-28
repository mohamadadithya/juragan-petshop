import { createUiSnapshot, type GameState } from '../sim';
import { STARTING_MAP } from '../sim/content/maps';
import { parseLayout } from '../sim/world/layout';
import { SCHEMA_VERSION, type SaveFile, type SaveListing } from './protocol';

// The worker owns the save format: it encodes, decodes and migrates, so the main thread
// only stores strings and never parses a large save (PLAN section 4).

type VersionedSave = { schemaVersion: number; state: Record<string, unknown> } & Record<
  string,
  unknown
>;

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
