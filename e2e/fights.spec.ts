import { expect } from '@playwright/test';

import { openGame } from './game';
import { test } from './test';

test('opens a fight with everyone in it, and plays it', async ({ page }) => {
  const game = await openGame(page, 'fight=three-skirmishers&width=640&height=360&paused=1&seed=1');
  await game.evaluate((hook) => hook.frame(60));

  const count = await game.evaluate((hook) => hook.state().characters.length);
  expect(count).toBe(4);
});
