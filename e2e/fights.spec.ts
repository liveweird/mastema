import { expect } from '@playwright/test';

import { openGame } from './game';
import { test } from './test';

test('opens a fight with everyone in it, and plays it', async ({ page }) => {
  const game = await openGame(page, 'fight=three-skirmishers&width=640&height=360&paused=1&seed=1');
  await game.evaluate((hook) => hook.frame(60));

  const count = await game.evaluate((hook) => hook.state().characters.length);
  expect(count).toBe(4);
});

// Both borrow a look until they have their own. A console error would fail the test.
for (const fight of ['orc-warrior', 'orc-brute']) {
  test(`draws the fight against the ${fight.replace('-', ' ')}, and plays it`, async ({ page }) => {
    const game = await openGame(page, `fight=${fight}&width=640&height=360&paused=1&seed=1`);
    await game.evaluate((hook) => hook.frame(240));

    const characters = await game.evaluate((hook) => hook.state().characters);
    expect(characters).toHaveLength(2);
  });
}
