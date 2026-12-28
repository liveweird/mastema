import { expect } from '@playwright/test';

import { test } from './test';

// The title (docs/milestones/m6.md, slice 2): what an address that names no option shows.

declare global {
  interface Window {
    __asked?: { adapters: number; devices: number };
  }
}

/** Runs in the page before the game: counts what it asks WebGPU for. */
function countAsked(): void {
  const asked = { adapters: 0, devices: 0 };
  window.__asked = asked;
  type Method = (this: object, ...args: unknown[]) => unknown;
  const counted = (prototype: object, name: string, what: keyof typeof asked): void => {
    const methods = prototype as Record<string, Method>;
    const original = methods[name];
    if (!original) throw new Error(`WebGPU has no ${name}`);
    methods[name] = function (...args) {
      asked[what] += 1;
      return original.apply(this, args);
    };
  };
  counted(GPU.prototype, 'requestAdapter', 'adapters');
  counted(GPUAdapter.prototype, 'requestDevice', 'devices');
}

test('shows the title at the bare address and makes no graphics device', async ({ page }) => {
  const fetched: string[] = [];
  page.on('request', (request) => fetched.push(new URL(request.url()).pathname));
  await page.addInitScript(countAsked);

  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Mastema' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__asked?.adapters)).toBe(1);
  await expect(page.getByRole('button', { name: 'Enter the dungeon' })).toBeEnabled();
  await expect(page.getByRole('radio', { name: /^Warrior/ })).toBeChecked();
  expect(await page.evaluate(() => window.__asked?.devices)).toBe(0);
  // Nor is the game itself fetched, with its engine and its physics.
  expect(fetched.filter((path) => /\/(boot|jolt)-/.test(path))).toEqual([]);
});

test('enters the dungeon of the number that is typed, as the Rogue', async ({ page }) => {
  // The address is all that is asked: the dungeon itself is slow to load on the software renderer.
  await page.route(
    (url) => url.searchParams.has('dungeon'),
    (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  );
  await page.goto('/');
  await page.getByText('Rogue', { exact: true }).click();
  const dungeon = page.getByLabel('Dungeon', { exact: true });

  await dungeon.fill('seven');
  await dungeon.press('Enter');
  await expect(page.getByRole('alert')).toContainText('A dungeon is a whole number');

  await dungeon.fill('7');
  await dungeon.press('Enter');
  await page.waitForURL('/?dungeon=7&class=rogue');
});
