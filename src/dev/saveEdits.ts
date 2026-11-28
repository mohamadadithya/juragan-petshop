import { SCHEMA_VERSION, type SaveFile, type SaveListing } from '../worker/protocol';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Why the editor cannot work with `value`, or null when it can. The game checks the rest of
 *  the file's shape when loading it. */
export function saveProblem(value: unknown): string | null {
  if (!isObject(value) || !Number.isInteger(value.schemaVersion)) {
    return 'Not a save file: it needs a schemaVersion.';
  }
  if (Number(value.schemaVersion) > SCHEMA_VERSION) {
    return `Schema ${String(value.schemaVersion)} is newer than this game (${SCHEMA_VERSION}).`;
  }
  const { state, summary } = value;
  if (!isObject(state) || !isObject(summary)) return 'Not a save file: it needs state and summary.';
  if (!Array.isArray(state.ledger) || !Array.isArray(state.people)) {
    return 'Not a save file: state needs ledger and people lists.';
  }
  // Money must stay exact integer Rupiah (PLAN section 2).
  const amounts = [
    state.money,
    ...state.ledger.map((entry) => (isObject(entry) ? entry.amount : null)),
  ];
  if (!amounts.every((amount) => Number.isSafeInteger(amount))) {
    return 'Money and every ledger amount must be whole Rupiah.';
  }
  return null;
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
