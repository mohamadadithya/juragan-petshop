import { expect, test } from '@playwright/test';

// PLAN Phase 2 DoD: start a game, buy stock, run 1 day at 4x, the daily report appears.
test('plays the first day and shows the daily report', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('./');

  await page.getByLabel('Nama pemilik').fill('Budi');
  await page.getByLabel('Nama toko').fill('Toko Budi');
  await page.getByRole('button', { name: 'Buka toko' }).click();
  await expect(page.getByRole('heading', { name: 'Toko Budi' })).toBeVisible();

  const catFood = page.getByTestId('stock-cat-dry-food-1kg');
  await catFood.getByRole('button', { name: /^Pesan/ }).click();
  await expect(catFood).toContainText('+10 tiba pagi');

  await page.getByRole('button', { name: '4x' }).click();
  const report = page.getByTestId('day-report');
  await expect(report).toBeVisible({ timeout: 30_000 });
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
