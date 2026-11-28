import type { GameState, LedgerEntry } from './types';

// The only place money changes (PLAN section 2).
export function record(state: GameState, entry: LedgerEntry): void {
  if (!Number.isSafeInteger(entry.amount)) {
    throw new Error(`Ledger amount must be integer Rupiah, got ${entry.amount}`);
  }
  state.ledger.push(entry);
  state.money += entry.amount;
}
