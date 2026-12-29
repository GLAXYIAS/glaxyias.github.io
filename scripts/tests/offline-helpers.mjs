import { expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const OFFLINE_FILE = path.join(ROOT, 'dist-offline', 'index.html');

// The weather widget tries its live lookup, which fails closed inside the
// offline copy without touching the network. No other console error is OK.
export const ALLOWED_CONSOLE_ERRORS = [/\[System Error\] Live weather lookup stalled/];

export function watchOfflinePage(page) {
  const state = { requests: [], pageErrors: [], consoleErrors: [] };
  page.on('pageerror', (error) => state.pageErrors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') state.consoleErrors.push(message.text());
  });
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith('data:') && !url.startsWith('blob:')) state.requests.push(url);
  });
  return state;
}

export function expectOfflineClean(state) {
  expect(state.pageErrors).toEqual([]);
  const unexpectedConsole = state.consoleErrors.filter(
    (text) => !ALLOWED_CONSOLE_ERRORS.some((re) => re.test(text))
  );
  expect(unexpectedConsole).toEqual([]);
}

export async function expectOfflineToast(page, selector) {
  await page.evaluate(() => {
    const toast = document.getElementById('nx-offline-toast');
    if (toast) toast.style.display = 'none';
  });
  const before = page.url();
  await page.locator(selector).click();
  await expect(page.locator('#nx-offline-toast')).toBeVisible();
  await expect(page.locator('#nx-offline-toast')).toContainText('home page only');
  expect(page.url()).toBe(before);
}
