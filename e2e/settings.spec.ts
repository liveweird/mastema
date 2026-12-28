import { expect, type Page } from '@playwright/test';

import { openGame } from './game';
import { test } from './test';

// The settings (docs/milestones/m6.md, slice 4), on the title and over the halt's menu.

const panel = (page: Page) => page.getByRole('dialog', { name: 'Settings' });

test('keeps what is chosen on the title, for a game whose address names no size', async ({
  page,
}) => {
  await page.goto('/');
  const open = page.getByRole('button', { name: 'Settings' });
  await open.click();
  const settings = panel(page);
  // What waits for the next page is nothing to say where no run is.
  await expect(settings.getByText('This run keeps its picture')).toBeHidden();
  await settings.getByLabel('Loudness').fill('40');
  await settings.getByLabel('Resolution').selectOption('1600 × 900');
  await settings.getByLabel('Frame-time line').check();
  await settings.getByRole('button', { name: 'Close' }).click();
  await expect(settings).toBeHidden();
  await expect(open).toBeFocused();

  await page.reload();
  await open.click();
  await expect(settings.getByLabel('Loudness')).toHaveValue('40');
  await expect(settings.getByText('40 %')).toBeVisible();
  await expect(settings.getByLabel('Frame-time line')).toBeChecked();

  // Not waited for: the size and the line are there long before the fight begins.
  await page.goto('/?room=torch-room');
  await page.waitForFunction(() => document.querySelector('canvas')?.width === 1600);
  await expect(page.locator('#readout')).toContainText('draws', { timeout: 30_000 });
});

test('leaves the run halted as Escape closes the settings over the menu', async ({ page }) => {
  // Nothing here looks at the picture, and the room with nobody in it is the cheapest to run.
  const game = await openGame(page, 'room=torch-room&width=160&height=90');
  const tick = () => game.evaluate((hook) => hook.tick);
  const menu = page.getByRole('dialog', { name: 'Paused' });
  const open = menu.getByRole('button', { name: 'Settings' });
  const settings = panel(page);
  await page.keyboard.press('Escape');
  await open.click();
  await expect(settings.getByText('This run keeps its picture')).toBeVisible();
  const halted = await tick();

  // Neither key of the halt ends it from under the settings: P does nothing, Escape closes them.
  await settings.getByRole('button', { name: 'Close' }).focus();
  await page.keyboard.press('KeyP');
  await expect(settings).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(settings).toBeHidden();
  await expect(menu).toBeVisible();
  await expect(open).toBeFocused();
  expect(await tick()).toBe(halted);

  // Full screen leaves the menu on top, where it can be clicked, and leaving it keeps the halt.
  await menu.getByRole('button', { name: 'Full screen' }).click();
  await menu.getByRole('button', { name: 'Leave full screen' }).click();
  await expect(menu.getByRole('button', { name: 'Full screen' })).toBeVisible();
  expect(await tick()).toBe(halted);

  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await page.waitForFunction((from) => (window.__mastema?.tick ?? 0) > from, halted);
});
