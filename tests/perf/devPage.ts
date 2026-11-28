import { expect, type Page } from '@playwright/test';

// Shared by the long-running performance checks against the dev server.

/** Reads a number from the dev overlay; a short timeout, as a missing overlay never shows up later. */
export async function readNumber(page: Page, testId: string): Promise<number> {
  return Number(await page.getByTestId(testId).textContent({ timeout: 5_000 }));
}

/**
 * Fails as soon as the page has loaded again: a reload in the middle of a run resets every
 * counter and hides the dev overlay, so the measurement would be meaningless. The Vite client
 * reloads on a full-reload message or after losing its server connection; its console lines
 * go into the failure message to tell which.
 */
export function failOnReload(page: Page): () => void {
  let reloads = 0;
  const viteMessages: string[] = [];
  page.on('load', () => (reloads += 1));
  page.on('console', (message) => {
    if (message.text().startsWith('[vite]')) viteMessages.push(message.text());
  });
  return () =>
    expect(
      reloads,
      `the page reloaded during the measurement; Vite said: ${viteMessages.join(' | ') || '(nothing)'}`,
    ).toBe(0);
}
