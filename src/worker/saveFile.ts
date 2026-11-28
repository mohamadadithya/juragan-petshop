import { createUiSnapshot, type GameState } from '../sim';
import { SCHEMA_VERSION, type SaveFile, type SaveListing } from './protocol';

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
