import { describe, expect, it } from 'vitest';
import { createGame } from '@/sim';
import { isEditableSave, syncDerivedFields } from '@/dev/saveEdits';
import { decodeSave, encodeSave } from '@/worker/saveFile';

const saveFile = () =>
  decodeSave(encodeSave(createGame({ seed: 1, ownerName: 'Budi', shopName: 'Toko Uji' }), 0).file);

describe('syncDerivedFields', () => {
  it('keeps the ledger invariant and the listing in step with a raw money edit', () => {
    const file = saveFile();
    file.state.money = 42_000_000;
    file.state.shopName = 'Toko Baru';
    const listing = syncDerivedFields(file, 5);
    const ledgerTotal = file.state.ledger.reduce((sum, entry) => sum + entry.amount, 0);
    expect(file.state.money).toBe(file.state.startingCapital + ledgerTotal);
    expect(listing).toMatchObject({ money: 42_000_000, shopName: 'Toko Baru', savedAt: 5 });
    expect(file.savedAt).toBe(5);
    expect(decodeSave(JSON.stringify(file)).state.money).toBe(42_000_000);
  });
});

describe('isEditableSave', () => {
  it('accepts a save file and rejects other JSON', () => {
    expect(isEditableSave(saveFile())).toBe(true);
    for (const value of [
      null,
      {},
      { schemaVersion: 7 },
      [],
      'x',
      { schemaVersion: 7, state: {} },
    ]) {
      expect(isEditableSave(value)).toBe(false);
    }
  });
});
