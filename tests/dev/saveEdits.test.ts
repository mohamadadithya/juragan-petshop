import { describe, expect, it } from 'vitest';
import { createGame } from '@/sim';
import { saveProblem, syncDerivedFields } from '@/dev/saveEdits';
import { SCHEMA_VERSION } from '@/worker/protocol';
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

describe('saveProblem', () => {
  it('accepts a save file and explains what is wrong with other JSON', () => {
    expect(saveProblem(saveFile())).toBeNull();
    const broken = [
      null,
      {},
      [],
      'x',
      { schemaVersion: SCHEMA_VERSION },
      { schemaVersion: SCHEMA_VERSION, state: {}, summary: {} },
      { ...saveFile(), schemaVersion: SCHEMA_VERSION + 1 },
      { ...saveFile(), state: { ...saveFile().state, money: 1.5 } },
      { ...saveFile(), state: { ...saveFile().state, ledger: [{ amount: '5000' }] } },
      { ...saveFile(), state: { ...saveFile().state, ledger: [null] } },
    ];
    for (const value of broken) expect(saveProblem(value)).toEqual(expect.any(String));
  });
});
