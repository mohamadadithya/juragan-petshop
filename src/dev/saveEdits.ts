import type { SaveFile, SaveListing } from '../worker/protocol';

/** Sets the cash and moves the starting capital by the same amount, so money still equals the
 *  starting capital plus the ledger (PLAN section 10, invariant 2). */
export function setMoney(file: SaveFile, money: number): void {
  const delta = Math.round(money) - file.state.money;
  file.state.money += delta;
  file.state.startingCapital += delta;
  file.summary.money = file.state.money;
}

/** The main menu listing for an edited file. */
export function listingOf(file: SaveFile, savedAt: number): SaveListing {
  return { ...file.summary, savedAt };
}
