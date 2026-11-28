import { expect, test } from '@playwright/test';

test('page shows PONG from the worker', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('worker-status')).toHaveText('PONG dari worker');
});
