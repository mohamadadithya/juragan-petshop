import type { SaveFile, SaveListing } from '../worker/protocol';

/** Enough of a save file for the editor to show it; the game checks the rest when loading. */
export function isEditableSave(value: unknown): value is SaveFile {
  if (typeof value !== 'object' || value === null) return false;
  const file = value as Partial<Record<keyof SaveFile, unknown>>;
  const isObject = (item: unknown) => typeof item === 'object' && item !== null;
  return Number.isInteger(file.schemaVersion) && isObject(file.state) && isObject(file.summary);
}

/**
 * Brings the derived fields in line with the edited state before saving. Money edits do not
 * write a ledger entry (they are not part of play): the starting capital absorbs them instead, so
 * money still equals the starting capital plus the ledger (PLAN section 10, invariant 2).
 * The day in the summary stays as it was: it needs the sim's clock.
 */
export function syncDerivedFields(file: SaveFile, savedAt: number): SaveListing {
  const { state } = file;
  const ledgerTotal = state.ledger.reduce((sum, entry) => sum + entry.amount, 0);
  state.startingCapital = state.money - ledgerTotal;
  const owner = state.people.find((person) => person.role === 'owner');
  file.summary = {
    ...file.summary,
    shopName: state.shopName,
    ownerName: owner?.name ?? file.summary.ownerName,
    money: state.money,
  };
  file.savedAt = savedAt;
  return { ...file.summary, savedAt };
}
