import { expect, it } from 'vitest';
import { createGame } from '@/sim';
import { listingOf, setMoney } from '@/dev/saveEdits';
import { decodeSave, encodeSave } from '@/worker/saveFile';

it('changes money without breaking the ledger invariant and keeps the menu listing in step', () => {
  const state = createGame({ seed: 1, ownerName: 'Budi', shopName: 'Toko Uji' });
  const file = decodeSave(encodeSave(state, 0).file);
  setMoney(file, 42_000_000);
  const ledgerTotal = file.state.ledger.reduce((sum, entry) => sum + entry.amount, 0);
  expect(file.state.money).toBe(42_000_000);
  expect(file.state.money).toBe(file.state.startingCapital + ledgerTotal);
  expect(listingOf(file, 5)).toMatchObject({ money: 42_000_000, savedAt: 5, shopName: 'Toko Uji' });
  expect(decodeSave(JSON.stringify(file)).state.money).toBe(42_000_000);
});
