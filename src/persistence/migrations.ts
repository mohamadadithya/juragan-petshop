type VersionedSave = { schemaVersion: number } & Record<string, unknown>;

/**
 * migrate_vN_to_vN1 functions, keyed by the version they upgrade from (PLAN section 4).
 * Version 1 is the first schema, so there is nothing to migrate yet.
 */
const MIGRATIONS: Record<number, (save: VersionedSave) => VersionedSave> = {};

function isVersionedSave(value: unknown): value is VersionedSave {
  return (
    typeof value === 'object' &&
    value !== null &&
    Number.isInteger((value as { schemaVersion?: unknown }).schemaVersion)
  );
}

/** Upgrades a parsed save one version at a time until it reaches `targetVersion`. */
export function migrate(value: unknown, targetVersion: number): VersionedSave {
  if (!isVersionedSave(value)) throw new Error('Not a save file');
  if (value.schemaVersion > targetVersion) {
    throw new Error(`Save is from a newer game version (${value.schemaVersion})`);
  }
  let save = value;
  while (save.schemaVersion < targetVersion) {
    const upgrade = MIGRATIONS[save.schemaVersion];
    if (!upgrade) throw new Error(`No migration from schema version ${save.schemaVersion}`);
    save = upgrade(save);
  }
  return save;
}
