import { expect, test, type Page } from '@playwright/test';

// PLAN Phase 2 DoD: 0 long tasks > 50 ms during 5 minutes of play at 4x; UI updates <= 4 per second.
const PLAY_MS = 5 * 60_000;
// PLAN section 8: also measure with 4x CPU throttling (`CPU_THROTTLE=4 pnpm test:perf`).
const CPU_THROTTLE = Number(process.env.CPU_THROTTLE ?? 1);

async function readNumber(page: Page, testId: string): Promise<number> {
  return Number(await page.getByTestId(testId).textContent());
}

test('5 minutes at 4x stay free of long tasks', async ({ page }) => {
  if (CPU_THROTTLE > 1) {
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE });
  }
  // Our own record of every long task, to report when they happen (not only how many).
  await page.addInitScript(() => {
    const entries: { at: number; ms: number }[] = [];
    Object.assign(window, { longTaskLog: entries });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        entries.push({ at: Math.round(entry.startTime), ms: Math.round(entry.duration) });
      }
    }).observe({ type: 'longtask', buffered: true });
  });
  await page.goto('./');
  await page.getByLabel('Nama pemilik').fill('Budi');
  await page.getByLabel('Nama toko').fill('Toko Budi');
  await page.getByRole('button', { name: 'Buka toko' }).click();
  await page.keyboard.press('`');
  await page.getByTestId('closed-shop').getByRole('button', { name: 'Buka toko hari 1' }).click();
  await page.getByRole('button', { name: '4x' }).click();

  const longTasksAtStart = await readNumber(page, 'dev-long-tasks');
  const uiUpdatesAtStart = await readNumber(page, 'dev-ui-total');
  const startedAt = Date.now();
  while (Date.now() - startedAt < PLAY_MS) {
    const openNextDay = page.getByRole('button', { name: /^Buka toko hari/ });
    if (await openNextDay.isVisible()) {
      for (const order of await page.getByRole('button', { name: /^Pesan/ }).all()) {
        if (await order.isEnabled()) await order.click();
      }
      await openNextDay.click();
    }
    await page.waitForTimeout(1000);
  }
  const seconds = (Date.now() - startedAt) / 1000;
  const log = await page.evaluate(
    () => (window as unknown as { longTaskLog: { at: number; ms: number }[] }).longTaskLog,
  );
  console.log(JSON.stringify({ longTaskLog: log }));
  const longTasks = (await readNumber(page, 'dev-long-tasks')) - longTasksAtStart;
  const uiUpdates = (await readNumber(page, 'dev-ui-total')) - uiUpdatesAtStart;
  const maxUiPerSecond = await readNumber(page, 'dev-ui-max');
  console.log(
    JSON.stringify({
      cpuThrottle: CPU_THROTTLE,
      seconds,
      longTasks,
      uiUpdatesPerSecond: uiUpdates / seconds,
      maxUiPerSecond,
    }),
  );

  expect(longTasks).toBe(0);
  expect(uiUpdates / seconds).toBeLessThanOrEqual(4);
});
