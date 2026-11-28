import { expect, test, type Page } from '@playwright/test';
import { applyCommands, createGame, type GameState } from '@/sim';
import { stages } from '@/sim/content/stages';
import { encodeSave } from '@/worker/saveFile';

// PLAN Phase 2 DoD: start a game, buy stock, run 1 day at 4x, the daily report appears.
test('plays the first day and shows the daily report', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('./');

  await page.getByLabel('Nama pemilik').fill('Budi');
  await page.getByLabel('Nama toko').fill('Toko Budi');
  await page.getByRole('button', { name: 'Buka toko' }).click();
  await expect(page.getByRole('heading', { name: 'Toko Budi' })).toBeVisible();

  const catFood = page.getByTestId('stock-cat-dry-food-1kg');
  // The product art from the shelves shows next to the name.
  await expect(catFood.locator('img.icon')).toHaveAttribute('src', /^data:image\//);
  await catFood.getByRole('button', { name: /^Pesan/ }).click();
  await expect(catFood).toContainText('+10 tiba pagi');

  // PLAN section 6: the game starts closed; orders placed while preparing are there at opening.
  const prepare = page.getByTestId('closed-shop');
  await expect(prepare).toContainText('Persiapan hari pertama');
  await expect(page.getByTestId('clock')).toHaveText('Tutup');
  await prepare.getByRole('button', { name: 'Buka toko hari 1' }).click();
  await expect(catFood).not.toContainText('tiba pagi');
  await expect(catFood).toContainText(/Rak \d+\/50/);
  await page.getByRole('button', { name: '4x' }).click();
  const report = page.getByTestId('day-report');
  // One open day at 4x takes 45 s of real time (PLAN section 4).
  await expect(report).toBeVisible({ timeout: 60_000 });
  await expect(report).toContainText('Laporan hari 1');

  await report.getByRole('button', { name: 'Buka toko hari 2' }).click();
  await expect(catFood).not.toContainText('tiba pagi');
});

test('rejects names that are too short', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Nama pemilik').fill('B');
  await page.getByLabel('Nama toko').fill('Toko Budi');
  await page.getByRole('button', { name: 'Buka toko' }).click();
  await expect(page.getByRole('alert')).toHaveText('Nama pemilik harus 2–24 karakter.');
});

test('saves to a slot and loads it back from the menu', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Nama pemilik').fill('Sari');
  await page.getByLabel('Nama toko').fill('Toko Sari');
  await page.getByRole('button', { name: 'Buka toko' }).click();
  await page
    .getByTestId('stock-pet-toy')
    .getByRole('button', { name: /^Pesan/ })
    .click();
  // Snapshots arrive at most every 250 ms: wait for the order to show before reading money.
  await expect(page.getByTestId('stock-pet-toy')).toContainText('+10 tiba pagi');
  const money = await page.getByTestId('money').textContent();

  await page.getByRole('button', { name: 'Simpan' }).click();
  await page.getByRole('button', { name: /^Slot 1/ }).click();
  await expect(page.getByText('Tersimpan di Slot 1')).toBeVisible();

  await page.getByRole('button', { name: 'Menu' }).click();
  const slot = page.getByRole('listitem').filter({ hasText: 'Slot 1' });
  await expect(slot).toContainText('Toko Sari');
  await slot.getByRole('button', { name: 'Muat' }).click();

  await expect(page.getByRole('heading', { name: 'Toko Sari' })).toBeVisible();
  await expect(page.getByTestId('money')).toHaveText(money ?? '');
  await expect(page.getByTestId('stock-pet-toy')).toContainText('+10 tiba pagi');
});

test('changes a sell price while the day is running', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Nama pemilik').fill('Budi');
  await page.getByLabel('Nama toko').fill('Toko Budi');
  await page.getByRole('button', { name: 'Buka toko' }).click();
  await page.getByTestId('closed-shop').getByRole('button', { name: 'Buka toko hari 1' }).click();
  await page.getByRole('button', { name: '4x' }).click();

  const toy = page.getByTestId('stock-pet-toy');
  const price = toy.getByLabel('Harga jual Mainan hewan');
  await price.fill('30000');
  // Several snapshots arrive meanwhile; the typed value must survive them.
  await page.waitForTimeout(1000);
  await expect(price).toHaveValue('30000');
  await toy.getByRole('button', { name: 'Ubah' }).click();
  await expect(toy).toContainText('untung Rp 15.000/unit');
});

test('tells the player when a save cannot be loaded', async ({ page }) => {
  await page.goto('./');
  // A save whose state is broken, e.g. written by an older development build.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('keyval-store');
        open.onupgradeneeded = () => open.result.createObjectStore('keyval');
        open.onsuccess = () => {
          const store = open.result.transaction('keyval', 'readwrite').objectStore('keyval');
          const summary = {
            savedAt: 1,
            shopName: 'Toko Rusak',
            ownerName: 'Budi',
            day: 3,
            money: 1,
          };
          store.put(summary, 'save-summary:slot-1');
          store.put(
            JSON.stringify({ schemaVersion: 1, savedAt: 1, seed: 1, tick: 1, summary, state: {} }),
            'save:slot-1',
          );
          store.transaction.oncomplete = () => resolve();
          store.transaction.onerror = () => reject(store.transaction.error);
        };
      }),
  );
  await page.reload();
  const slot = page.getByRole('listitem').filter({ hasText: 'Slot 1' });
  await expect(slot).toContainText('Toko Rusak');
  await slot.getByRole('button', { name: 'Muat' }).click();
  await expect(page.getByText('Save tidak bisa dimuat')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Juragan Petshop' })).toBeVisible();
});

test('shows the owner name when hovering the owner in the world', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('./');
  await page.getByLabel('Nama pemilik').fill('Budi');
  await page.getByLabel('Nama toko').fill('Toko Budi');
  await page.getByRole('button', { name: 'Buka toko' }).click();
  const world = page.getByTestId('world');
  await expect(world.locator('canvas')).toBeVisible();
  // Hide the stock panel so the whole shop is in view and the canvas gets the pointer.
  await page.getByRole('button', { name: 'Stok' }).click();
  const box = await world.boundingBox();
  if (!box) throw new Error('world has no size');

  // Remember in the page whether the owner's tooltip ever appeared, so the sweep below only
  // moves the mouse and checks once per row (fast on slow CI runners).
  await page.evaluate(() => {
    new MutationObserver(() => {
      const tooltip = document.querySelector('[role="tooltip"]');
      if (tooltip?.textContent?.includes('Budi (Pemilik)')) document.body.dataset.ownerSeen = 'yes';
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  const ownerSeen = () => page.evaluate(() => document.body.dataset.ownerSeen === 'yes');

  // Sweep the middle of the canvas until the cursor lands on the owner behind the counter.
  const step = 20;
  for (let y = box.y + box.height * 0.25; y < box.y + box.height * 0.85; y += step) {
    for (let x = box.x + box.width * 0.3; x < box.x + box.width * 0.9; x += step) {
      await page.mouse.move(x, y);
    }
    if (await ownerSeen()) return;
  }
  throw new Error('No tooltip found over the owner');
});

test('loading the end-of-day autosave shows the closed shop with a way to open it', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('./');
  await page.getByLabel('Nama pemilik').fill('Budi');
  await page.getByLabel('Nama toko').fill('Toko Malam');
  await page.getByRole('button', { name: 'Buka toko' }).click();
  await page.getByTestId('closed-shop').getByRole('button', { name: 'Buka toko hari 1' }).click();
  await page.getByRole('button', { name: '4x' }).click();
  await expect(page.getByTestId('day-report')).toBeVisible({ timeout: 60_000 });

  await page.getByRole('button', { name: 'Menu' }).click();
  const autosave = page.getByRole('listitem').filter({ hasText: 'Simpan otomatis' });
  await expect(autosave).toContainText('Toko Malam');
  await autosave.getByRole('button', { name: 'Muat' }).click();

  const closed = page.getByTestId('closed-shop');
  await expect(closed).toContainText('Toko tutup');
  await expect(page.getByTestId('clock')).toHaveText('Tutup');
  await closed.getByRole('button', { name: 'Buka toko hari 2' }).click();
  await expect(closed).toBeHidden();
  await expect(page.getByTestId('clock')).not.toHaveText('Tutup');
});

// PLAN Phase 4: hire a named candidate, rename them and fire them from the staff panel.
test('hires, renames and fires an employee', async ({ page }) => {
  await page.goto('./');
  await page.getByLabel('Nama pemilik').fill('Budi');
  await page.getByLabel('Nama toko').fill('Toko Budi');
  await page.getByRole('button', { name: 'Buka toko' }).click();
  await page.getByRole('button', { name: 'Karyawan' }).click();

  const panel = page.getByTestId('staff-panel');
  await expect(panel).toContainText('0/10 orang');
  const candidate = panel.locator('[data-testid^="candidate-"]').first();
  const name = (await candidate.locator('strong').textContent()) ?? '';
  expect(name).toMatch(/^\S+ \S+/);
  await candidate.getByRole('button', { name: 'Rekrut' }).click();
  const employee = panel.locator('[data-testid^="staff-"]').first();
  await expect(employee).toContainText(name);
  await expect(panel).toContainText('1/10 orang');

  await employee.getByRole('button', { name: 'Ganti nama' }).click();
  await employee.getByLabel(`Nama baru untuk ${name}`).fill('Rina Kasir');
  await employee.getByRole('button', { name: 'Simpan' }).click();
  await expect(employee).toContainText('Rina Kasir');

  await employee.getByRole('button', { name: 'Pecat' }).click();
  await employee.getByRole('button', { name: 'Yakin pecat?' }).click();
  await expect(panel).toContainText('0/10 orang');
});

// PLAN Phase 5: a save that meets the shop requirements; renovate it from the business panel.
/** Puts `state` into save slot 1 and loads it from the main menu. */
async function loadSave(page: Page, state: GameState): Promise<void> {
  const { file, listing } = encodeSave(state, 1);
  await page.goto('./');
  await page.evaluate(
    ({ file, listing }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('keyval-store');
        open.onupgradeneeded = () => open.result.createObjectStore('keyval');
        open.onsuccess = () => {
          const store = open.result.transaction('keyval', 'readwrite').objectStore('keyval');
          store.put(listing, 'save-summary:slot-1');
          store.put(file, 'save:slot-1');
          store.transaction.oncomplete = () => resolve();
          store.transaction.onerror = () => reject(store.transaction.error);
        };
      }),
    { file, listing },
  );
  await page.reload();
  await page
    .getByRole('listitem')
    .filter({ hasText: listing.shopName })
    .getByRole('button', { name: 'Muat' })
    .click();
}

test('renovates the kiosk into a shop and lists the new products', async ({ page }) => {
  const state = createGame({ seed: 5, ownerName: 'Budi', shopName: 'Toko Maju' });
  state.cumulativeRevenue = stages[1].requires.cumulativeRevenue;
  state.reputation = stages[1].requires.reputation + 10;
  state.money = stages[1].renovationCost * 2;
  await loadSave(page, state);

  await page.getByRole('button', { name: 'Usaha' }).click();
  const panel = page.getByTestId('business-panel');
  await expect(panel).toContainText('Tahap: Kios');
  await panel.getByRole('button', { name: /^Renovasi/ }).click();
  await expect(page.getByTestId('milestone')).toContainText('Toko dibuka!');
  await page.getByTestId('milestone').getByRole('button', { name: 'Lanjut' }).click();
  await expect(panel).toContainText('Tahap: Toko');

  await panel.getByRole('button', { name: 'Atur rak' }).click();
  await expect(panel).toContainText('Klik rak yang mau dipindah.');
  await panel.getByRole('button', { name: 'Selesai' }).click();

  await page.getByRole('button', { name: 'Stok' }).click();
  await expect(page.getByTestId('stock-wet-cat-food')).toBeVisible();
});

test('renovates the shop into grooming, lists the services and offers groomers', async ({
  page,
}) => {
  const state = createGame({ seed: 5, ownerName: 'Budi', shopName: 'Toko Maju' });
  state.cumulativeRevenue = stages[1].requires.cumulativeRevenue;
  state.reputation = stages[1].requires.reputation + 10;
  state.money = stages[1].renovationCost;
  applyCommands(state, [{ type: 'BUY_UPGRADE' }]);
  state.cumulativeRevenue = stages[2].requires.cumulativeRevenue;
  state.money = stages[2].renovationCost * 2;
  await loadSave(page, state);

  await page.getByRole('button', { name: 'Usaha' }).click();
  const panel = page.getByTestId('business-panel');
  await panel.getByRole('button', { name: /^Renovasi/ }).click();
  await expect(page.getByTestId('milestone')).toContainText('Ruang grooming dibuka!');
  await page.getByTestId('milestone').getByRole('button', { name: 'Lanjut' }).click();
  await expect(panel).toContainText('Tahap: Grooming');

  await page.getByRole('button', { name: 'Stok' }).click();
  const bath = page.getByTestId('service-bath');
  await bath.getByRole('spinbutton').fill('70000');
  await bath.getByRole('button', { name: 'Ubah' }).click();
  await expect(bath.getByRole('button', { name: 'Ubah' })).toBeDisabled();

  await page.getByRole('button', { name: 'Karyawan' }).click();
  const groomers = page.getByTestId('staff-panel').getByRole('listitem').filter({
    hasText: 'Groomer',
  });
  await expect(groomers).toHaveCount(3);
});
