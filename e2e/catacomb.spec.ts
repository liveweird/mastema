import { expect } from '@playwright/test';

import { openGame } from './game';
import { test } from './test';

const QUERY = 'room=catacomb&width=640&height=360&paused=1&seed=1&atlas=2048';

test('draws the catacomb as before', async ({ page }) => {
  const game = await openGame(page, QUERY);
  await game.evaluate((hook) => hook.frame(120));

  // After an intended change to the look, run `make e2e-update SPEC=catacomb` and give the reason in
  // the pull request. The limits are those of the torch room (docs/adr/0003).
  await expect(page.locator('canvas')).toHaveScreenshot('catacomb.png', {
    threshold: 0.02,
    maxDiffPixels: 10,
  });

  const msPerFrame = await game.evaluate(async (hook) => {
    const frames = 3;
    const start = performance.now();
    for (let tick = 121; tick <= 120 + frames; tick++) await hook.frame(tick);
    return (performance.now() - start) / frames;
  });
  // Recorded in docs/adr/0003, from this line in the logs of each machine.
  console.log(`catacomb, per frame: ${msPerFrame.toFixed(0)} ms`);
});

// What each of these shots shows is held by apps/game/test/shots.test.ts. Here it is drawn.
// `off=soft` saves a third of each frame on SwiftShader. The picture above has the soft shadows.
for (const [picture, shot] of [
  // The Warrior hears the goblin and does not see it: a ring where it is, and no figure.
  ['catacomb-hidden.png', 'catacomb-heard'],
  // He stands behind a pier, which has faded.
  ['catacomb-faded.png', 'catacomb-behind-wall'],
] as const) {
  test(`draws ${shot} as before`, async ({ page }) => {
    const game = await openGame(page, `shot=${shot}&width=640&height=360&atlas=2048&off=soft`);
    await game.evaluate((hook) => hook.frame(hook.tick));

    await expect(page.locator('canvas')).toHaveScreenshot(picture, {
      threshold: 0.02,
      maxDiffPixels: 10,
    });
  });
}
