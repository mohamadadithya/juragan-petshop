import { describe, expect, it } from 'vitest';
import { decodeSave } from '@/persistence/saves';
import { hashState } from '@/sim';
import { encodeSave } from '@/worker/saveFile';
import { SCHEMA_VERSION } from '@/worker/protocol';
import { bots } from '../balance/bots';
import { runGame } from '../balance/run';

describe('save files', () => {
  it('round-trips a 30-day game to an identical state hash', () => {
    const { state } = runGame({ seed: 11, days: 30, bot: bots.fair });
    const { file: text } = encodeSave(state, 1_700_000_000_000);
    const file = decodeSave(text);
    expect(hashState(file.state)).toBe(hashState(state));
    expect(file).toMatchObject({
      schemaVersion: SCHEMA_VERSION,
      savedAt: 1_700_000_000_000,
      seed: 11,
      tick: state.tick,
      summary: { shopName: 'Toko Bot', ownerName: 'Bot', day: 31, money: state.money },
    });
  });

  it('rejects text that is not a save file', () => {
    expect(() => decodeSave('not json')).toThrow();
    expect(() => decodeSave('{"hello":1}')).toThrow();
  });

  it('rejects saves from a newer version of the game', () => {
    const { state } = runGame({ seed: 1, days: 1, bot: bots.fair });
    const file = JSON.parse(encodeSave(state, 0).file);
    file.schemaVersion = SCHEMA_VERSION + 1;
    expect(() => decodeSave(JSON.stringify(file))).toThrow(/newer/);
  });
});
