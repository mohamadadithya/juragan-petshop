import { createUiSnapshot, type GameState } from '../sim';
import { SCHEMA_VERSION, type SaveFile } from './protocol';

/** Serializes a game in the worker, so large states never block the main thread. */
export function encodeSave(state: GameState, savedAt: number): string {
  const { shopName, ownerName, day, money } = createUiSnapshot(state);
  const file: SaveFile = {
    schemaVersion: SCHEMA_VERSION,
    savedAt,
    seed: state.seed,
    tick: state.tick,
    summary: { shopName, ownerName, day, money },
    state,
  };
  return JSON.stringify(file);
}
