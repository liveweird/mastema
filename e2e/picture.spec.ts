import { expect } from '@playwright/test';

import { brightness, openGame } from './game';
import { test } from './test';

const ROOM = 'room=torch-room&paused=1&seed=1';

test('says where on the canvas a point of the world is seen', async ({ page }) => {
  const game = await openGame(page, `${ROOM}&width=640&height=360`);
  await game.evaluate((hook) => hook.frame(1));
  // The torch burns at the first. The second is where the two far walls meet the floor.
  const [flame, dark] = await game.evaluate((hook) => [
    hook.screenOf(1, 1.7, 0.6),
    hook.screenOf(-6, 0, -5),
  ]);
  if (!flame || !dark) throw new Error('The camera sees neither');

  const picture = await page.locator('canvas').screenshot();
  const [atTheFlame, inTheDark] = await brightness(page, picture, [flame, dark]);

  // The lit floor around the flame reads about 110.
  expect(atTheFlame).toBeGreaterThan(150);
  expect(inTheDark).toBeLessThan(10);
});

test('draws without the effects that the URL turns off, on the atlas it names', async ({
  page,
}) => {
  const pictureOf = async (more: string): Promise<Buffer> => {
    const game = await openGame(page, `${ROOM}&width=320&height=180${more}`);
    await game.evaluate((hook) => hook.frame(1));
    return page.locator('canvas').screenshot();
  };
  const whole = await pictureOf('');
  // The same again without a switch, or any two pictures might differ.
  expect((await pictureOf('')).equals(whole)).toBe(true);

  for (const more of ['&off=fog', '&atlas=256']) {
    expect((await pictureOf(more)).equals(whole), more).toBe(false);
  }
});
