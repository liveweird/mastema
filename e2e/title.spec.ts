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
  // Nor is the game itself fetched, with its engine and its physics, nor a panel nobody asked for.
  const early = /\/(boot|jolt|models|how-to-panel|keys-panel|credits-panel)-/;
  expect(fetched.filter((path) => early.test(path))).toEqual([]);

  // "How to play" is for the class that is chosen (docs/milestones/m6.md, slice 11).
  await page.getByText('Rogue', { exact: true }).click();
  const teaches = page.getByRole('button', { name: 'How to play' });
  await teaches.click();
  const how = page.getByRole('dialog', { name: 'How to play' });
  await expect(how.getByRole('heading', { name: 'The Rogue’s skills' })).toBeVisible();
  await expect(how).toContainText('Backstab');
  // The keyboard alone scrolls it, at this size, and closes it.
  const scrolls = how.getByRole('group');
  await expect(scrolls).toBeFocused();
  await page.keyboard.press('PageDown');
  await expect.poll(() => scrolls.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(how).toBeHidden();
  await expect(teaches).toBeFocused();

  await page.getByRole('button', { name: 'Credits' }).click();
  const credits = page.getByRole('dialog', { name: 'Credits' });
  await expect(credits).toContainText('Kay Lousberg');
  await expect(credits).toContainText('playcanvas');
  for (const link of await credits.getByRole('link').all()) {
    const address = await link.getAttribute('href');
    expect((await page.request.get(address ?? '')).ok(), address ?? '').toBe(true);
  }
});

test('enters the dungeon of the number that is typed, as the Rogue, on Hard', async ({ page }) => {
  // The address is all that is asked: the dungeon itself is slow to load on the software renderer.
  await page.route(
    (url) => url.searchParams.has('dungeon'),
    (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  );
  await page.goto('/');
  await page.getByText('Rogue', { exact: true }).click();
  // The line of the chosen level alone shows.
  await expect(page.getByRole('radio', { name: 'Normal' })).toBeChecked();
  await expect(page.locator('#level-hard')).toBeHidden();
  await page.getByText('Hard', { exact: true }).click();
  await expect(page.locator('#level-hard')).toBeVisible();
  await expect(page.locator('#level-normal')).toBeHidden();
  const dungeon = page.getByLabel('Dungeon', { exact: true });

  await dungeon.fill('seven');
  await dungeon.press('Enter');
  await expect(page.getByRole('alert')).toContainText('A dungeon is a whole number');

  await dungeon.fill('7');
  await dungeon.press('Enter');
  await page.waitForURL('/?dungeon=7&class=rogue&level=hard');
});

test('says what Easy does, on a title that still fits 1280x720', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');

  await page.getByText('Easy', { exact: true }).click();

  await expect(page.locator('#level-easy')).toHaveText(
    'Foes hit half as hard, slip more and lose heart sooner. You start with two healing potions.',
  );
  const scrolls = () =>
    page.locator('#title').evaluate((title) => title.scrollHeight - title.clientHeight);
  expect(await scrolls()).toBe(0);
});

test('lists the runs that have ended, exports them and imports them again', async ({ page }) => {
  const run = {
    id: 'a-1',
    playerClass: 'rogue',
    dungeon: 7,
    outcome: 'escaped',
    taken: 2,
    treasures: 3,
    worth: 350,
    ticks: 60 * 252,
    began: '2026-12-28T12:00:00.000Z',
  };
  await page.goto('/');
  await page.evaluate(
    (record) => {
      localStorage.setItem('mastema.record', record);
    },
    JSON.stringify([run]),
  );
  const runs = page.getByRole('dialog', { name: 'Your runs' });
  const open = page.getByRole('button', { name: 'Your runs' });
  await open.click();

  const downloaded = page.waitForEvent('download');
  await runs.getByRole('button', { name: 'Export' }).click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toMatch(/^mastema-\d{4}-\d\d-\d\d\.json$/);
  const path = await file.path();
  await page.evaluate(() => {
    localStorage.clear();
  });
  await page.reload();
  await open.click();
  await expect(runs.getByText('No run has ended yet.')).toBeVisible();

  await runs.getByLabel('A file to import').setInputFiles(path);

  await expect(runs.getByRole('status')).toHaveText('Imported 1 run.');
  await expect(runs.getByRole('listitem')).toContainText('Rogue · Dungeon 7 · Escaped');
  await expect(runs.getByRole('listitem')).toContainText('Treasure 2 of 3, worth 350');
  await expect(runs.getByRole('button', { name: 'Again' })).toBeEnabled();
});
