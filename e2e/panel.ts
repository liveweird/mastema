// The debug panel, as the browser tests work it.
import { expect, type JSHandle, type Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import { openGame } from './game';

/** Opens the game, draws this tick, and opens the panel. */
export async function openPanel(
  page: Page,
  query: string,
  tick: number,
): Promise<JSHandle<DebugHook>> {
  const game = await openGame(page, query);
  await game.evaluate((hook, to) => hook.frame(to), tick);
  await page.keyboard.press('Backquote');
  await expect(page.getByRole('button', { name: 'Mastema tuning' })).toBeVisible();
  return game;
}

/** Opens folders of the panel, one inside the other, by the mouse. */
export async function open(page: Page, ...folders: (string | RegExp)[]): Promise<void> {
  // Not exact: a title carries its arrow in its name. Only the folders that are open show theirs.
  for (const name of folders) {
    await page.getByRole('button', { name }).click();
    // Hidden while a folder is still opening, the panel would never finish and take no click again.
    await expect(page.locator('.lil-gui.lil-transition')).toHaveCount(0);
  }
}

/** The canvas with the panel hidden, after one more frame of the tick it is at. */
export async function canvasOf(page: Page, game: JSHandle<DebugHook>): Promise<Buffer> {
  await page.keyboard.press('Backquote');
  await game.evaluate((hook) => hook.frame(hook.tick));
  const picture = await page.locator('#view').screenshot();
  await page.keyboard.press('Backquote');
  return picture;
}
