import { expect } from '@playwright/test';

import { openGame } from './game';
import { test } from './test';

// The whole picture, compared with e2e/__screenshots__/duel.png. It is taken at the first tick, so
// that tuning never changes it. After an intended change to the look, run
// `make e2e-update SPEC=duel` and give the reason in the pull request.
test('draws the duel room at the first tick as before', async ({ page }) => {
  const game = await openGame(page, 'room=duel&width=640&height=360&paused=1&seed=1');
  await game.evaluate((hook) => hook.frame(1));

  // As strict as the picture of the torch room, and for the same reasons.
  await expect(page.locator('canvas')).toHaveScreenshot('duel.png', {
    threshold: 0.02,
    maxDiffPixels: 10,
  });
});
