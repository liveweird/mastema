import { expect, type Page } from '@playwright/test';

import { openGame } from './game';
import { test } from './test';

// The settings (docs/milestones/m6.md, slice 4), on the title and over the halt's menu.

const panel = (page: Page) => page.getByRole('dialog', { name: 'Settings' });

/**
 * Gives the dodge the key X in the panel of the keys, by the keyboard and the mouse, over the open
 * settings.
 */
async function chooseDodge(page: Page): Promise<void> {
  const open = panel(page).getByRole('button', { name: 'Keys' });
  const keys = page.getByRole('dialog', { name: 'Keys' });
  const dodge = keys.getByRole('button', { name: /^Dodge/ });
  const said = keys.getByRole('status');
  // An Enter that is held opens the panel, and does not press the row that then has the focus.
  await open.focus();
  await page.keyboard.down('Enter');
  await expect(keys).toBeVisible();
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(said).toContainText('Choose a row');
  await dodge.focus();
  await page.keyboard.press('Enter');
  await expect(said).toContainText('press a key or a mouse button');
  // The key of another act is refused and the row waits on; Escape gives the change up.
  await page.keyboard.press('KeyC');
  await expect(said).toContainText('C is taken by Sneak.');
  await page.keyboard.press('Escape');
  await expect(said).toHaveText('Dodge keeps Space.');
  await expect(keys).toBeVisible();
  // Space presses the row, and the left button, on the row that waits, is refused and no new press.
  await page.keyboard.press('Space');
  await said.click();
  await expect(said).toContainText('click the row itself');
  await dodge.click();
  await expect(said).toContainText('LMB is taken by Skill 1');
  await page.keyboard.press('KeyL');
  await expect(said).toHaveText('Dodge: L.');
  await expect(dodge).toBeFocused();
  // A row that does not wait lets Tab pass.
  await page.keyboard.press('Tab');
  await expect(dodge).not.toBeFocused();
  // Nor does an Escape that is held close the settings after the keys.
  await page.keyboard.down('Escape');
  await expect(keys).toBeHidden();
  await page.keyboard.down('Escape');
  await page.keyboard.up('Escape');
  await expect(panel(page)).toBeVisible();
  await expect(open).toBeFocused();
}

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
  await chooseDodge(page);
  await settings.getByRole('button', { name: 'Close' }).click();
  await expect(settings).toBeHidden();
  await expect(open).toBeFocused();

  await page.reload();
  await open.click();
  await expect(settings.getByLabel('Loudness')).toHaveValue('40');
  await expect(settings.getByText('40 %')).toBeVisible();
  await expect(settings.getByLabel('Frame-time line')).toBeChecked();
  await settings.getByRole('button', { name: 'Keys' }).click();
  const dodge = page.getByRole('dialog', { name: 'Keys' }).getByRole('button', { name: /^Dodge/ });
  await expect(dodge).toHaveText('Dodge L');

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
  // A page keeps the keys that it began with: they are changed on the title.
  await expect(settings.getByRole('button', { name: 'Keys' })).toBeHidden();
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
