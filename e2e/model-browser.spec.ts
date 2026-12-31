// The model browser (apps/game/src/models/): a figure on a stage of its own, under its lights.
import { expect, type JSHandle } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import { openGame, spotsOf } from './game';
import { test } from './test';

// The whole picture, compared with e2e/__screenshots__/model-browser.png. After an intended change
// to the look, run `make e2e-update SPEC=model-browser` and give the reason in the pull request.
test('draws a figure under its light, at a moment of its act', async ({ page }) => {
  const game = await openGame(
    page,
    'models=orc-brute&light=brazier&clip=brute-slam&paused=1&width=640&height=360&off=soft',
  );
  await game.evaluate((hook) => hook.frame(40));

  // As strict as the picture of the torch room, and for the same reasons.
  await expect(page.locator('canvas')).toHaveScreenshot('model-browser.png', {
    threshold: 0.02,
    maxDiffPixels: 10,
  });
});

/** Where a point a metre beside the figure lies in the picture. */
const beside = async (game: JSHandle<DebugHook>) => {
  const [spot] = await spotsOf(game, [{ x: 1, y: 0, z: 0 }]);
  if (!spot) throw new Error('It is not to be seen');
  return spot;
};

test('goes on by itself, and the mouse and the turntable move its camera', async ({ page }) => {
  const game = await openGame(page, 'models=warrior&width=320&height=180&off=soft');
  const act = () => game.evaluate((hook) => hook.models?.at() ?? -1);
  const begun = await act();
  await expect.poll(act).not.toBe(begun);

  const still = await beside(game);
  await page.mouse.move(320, 180);
  await page.mouse.wheel(0, -200);
  await expect.poll(async () => (await beside(game)).x).toBeGreaterThan(still.x + 0.01);
  const near = await beside(game);
  await page.mouse.down();
  // Far enough to see: by half as much the point is, by chance, as far to the side as before.
  await page.mouse.move(520, 180, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await beside(game)).x).not.toBeCloseTo(near.x, 2);

  await game.evaluate((hook) => hook.models?.reset());
  await expect.poll(async () => (await beside(game)).x).toBeCloseTo(still.x, 5);
  await game.evaluate((hook) => hook.models?.turntable(true));
  await expect.poll(async () => (await beside(game)).x).not.toBeCloseTo(still.x, 2);
});
