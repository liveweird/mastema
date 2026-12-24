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

test('shows what lies on a character', async ({ page }) => {
  const game = await openGame(page, 'fight=orc-brute&width=640&height=360&paused=1&seed=1');

  // He runs towards the brute, which hears him, and stands to take its Slam.
  const effects = await game.evaluate(async (hook) => {
    await hook.play([{ kind: 'move', character: 0, x: -1, z: 0, pace: 'run' }]);
    await hook.run(90);
    await hook.play([{ kind: 'move', character: 0, x: 0, z: 0, pace: 'walk' }]);
    for (let tick = 120; tick <= 600; tick += 30) {
      await hook.run(tick);
      const [player] = hook.state().characters;
      if (player && player.effects.length > 0) return player.effects.map(({ effect }) => effect);
    }
    return [];
  });

  expect(effects).toContain('head-wound');
});
