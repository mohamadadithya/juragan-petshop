import { expect, test } from '@playwright/test';
import { failOnReload, readNumber } from './devPage';

// PLAN Phase 3 DoD: 50 agents at 1x -> >= 58 fps (>= 30 with 4x CPU throttling) and
// <= 4 ms of main-thread scripting per frame. `CPU_THROTTLE=4 pnpm test:perf` for the throttled run.
// PLAN Phase 4 DoD: the same with 10 staff on top (`STAFF=10`).
const CPU_THROTTLE = Number(process.env.CPU_THROTTLE ?? 1);
const AGENTS = Number(process.env.AGENTS ?? 50);
/** 0 or 10: the dev overlay hires 10 staff at once. */
const STAFF = Number(process.env.STAFF ?? 0);
const MEASURE_MS = 10_000;

test(`world with ${AGENTS} customers and ${STAFF} staff at 1x`, async ({ page }) => {
  const session = await page.context().newCDPSession(page);
  await session.send('Performance.enable');
  if (CPU_THROTTLE > 1)
    await session.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE });

  await page.goto('./');
  await page.getByLabel('Nama pemilik').fill('Budi');
  await page.getByLabel('Nama toko').fill('Toko Budi');
  await page.getByRole('button', { name: 'Buka toko' }).click();
  await expect(page.getByTestId('world').locator('canvas')).toBeVisible();
  await page.keyboard.press('`');
  await page.getByRole('button', { name: String(AGENTS), exact: true }).click();
  if (STAFF > 0) await page.getByTestId('dev-hire-staff').click();
  await page.getByTestId('closed-shop').getByRole('button', { name: 'Buka toko hari 1' }).click();
  await page.getByRole('button', { name: '1x' }).click();
  const expectSamePage = failOnReload(page);
  await page.waitForTimeout(5_000);

  const scriptSeconds = async () => {
    const { metrics } = await session.send('Performance.getMetrics');
    return metrics.find((metric) => metric.name === 'ScriptDuration')?.value ?? 0;
  };
  const scriptBefore = await scriptSeconds();
  const frames = await page.evaluate(
    (durationMs) =>
      new Promise<number[]>((resolve) => {
        const times: number[] = [];
        const started = performance.now();
        const onFrame = (at: number) => {
          times.push(at);
          if (at - started < durationMs) requestAnimationFrame(onFrame);
          else resolve(times);
        };
        requestAnimationFrame(onFrame);
      }),
    MEASURE_MS,
  );
  const scriptMs = ((await scriptSeconds()) - scriptBefore) * 1000;
  const seconds = ((frames.at(-1) ?? 0) - (frames[0] ?? 0)) / 1000;
  const fps = (frames.length - 1) / seconds;
  const scriptingPerFrameMs = scriptMs / (frames.length - 1);
  expectSamePage();
  const agentsInShop = await readNumber(page, 'dev-agents');
  console.log(
    JSON.stringify({
      cpuThrottle: CPU_THROTTLE,
      agents: AGENTS,
      staff: STAFF,
      agentsInShop,
      fps,
      scriptingPerFrameMs,
    }),
  );

  // Counted after a tick, before the crowd is topped up again: a few may just have left.
  expect(agentsInShop).toBeGreaterThanOrEqual(AGENTS * 0.9 + STAFF);
  expect(fps).toBeGreaterThanOrEqual(CPU_THROTTLE > 1 ? 30 : 58);
  expect(scriptingPerFrameMs).toBeLessThanOrEqual(4);
});
