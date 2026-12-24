import { expect, type JSHandle, type Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import { SWITCHES } from '../apps/game/src/debug/picture';
import { brightness, openGame, spotsOf } from './game';
import { test } from './test';

const SMALL = 'width=320&height=180&paused=1&seed=1&atlas=2048';

/** Starts the game and gives the picture of a tick, drawn after those of the ticks before it. */
async function pictureOf(page: Page, query: string, ...ticks: readonly number[]): Promise<Buffer> {
  return draw(page, await openGame(page, query), ...ticks);
}

async function draw(
  page: Page,
  game: JSHandle<DebugHook>,
  ...ticks: readonly number[]
): Promise<Buffer> {
  for (const tick of ticks) await game.evaluate((hook, at) => hook.frame(at), tick);
  return page.locator('canvas').screenshot();
}

// Whatever is laid over the light can be taken away: then only the stone and its light are left.
test('draws the bare room when every effect is off', async ({ page }) => {
  await pictureOf(
    page,
    `room=torch-room&width=640&height=360&paused=1&seed=1&off=${SWITCHES.join(',')}`,
    120,
  );

  await expect(page.locator('canvas')).toHaveScreenshot('bare-room.png', {
    threshold: 0.02,
    maxDiffPixels: 10,
  });
});

test('draws fire, embers and dust by the tick alone', async ({ page }) => {
  const query = `room=light-kinds&${SMALL}`;
  const straight = await pictureOf(page, query, 90);

  // Whatever was drawn before, and in another start of the game.
  expect((await pictureOf(page, query, 10, 47, 90)).equals(straight)).toBe(true);
});

test('moves the fire, and leaves out what is switched off', async ({ page }) => {
  const query = `room=torch-room&${SMALL}`;
  // An ember is in the air on this tick.
  const game = await openGame(page, query);
  const all = await draw(page, game, 210);
  const next = await draw(page, game, 211);

  expect(next.equals(all)).toBe(false);
  // The bare room shows it for the others.
  for (const name of ['specks', 'dither']) {
    expect((await pictureOf(page, `${query}&off=${name}`, 210)).equals(all), name).toBe(false);
  }
});

test('shows a shaft as a beam that comes out of the dark', async ({ page }) => {
  // By `content/rooms/light-kinds.json`, half way down, 1.8 m under the light and beside it.
  const places = [
    { x: -4.8, y: 3, z: 2.4 },
    { x: -4.8, y: 4.7, z: 2.4 },
    { x: -6.3, y: 3, z: 3.9 },
  ];
  const lookAt = async (more: string): Promise<number[]> => {
    const game = await openGame(page, `room=light-kinds&${SMALL}&off=specks${more}`);
    await game.evaluate((hook) => hook.frame(1));
    const picture = await page.locator('canvas').screenshot();
    return brightness(page, picture, await spotsOf(game, places), { side: 4, linear: false });
  };

  const [beam = 0, top = 0, beside = 0] = await lookAt('');
  const [without = 0] = await lookAt(',fog');
  console.table({ beam, top, beside, without });

  expect(beam).toBeGreaterThan(beside + 12);
  // 0.2 of the beam. It would be 0.4 if it began at its light, as a point in the air.
  expect(top - beside).toBeLessThan(0.28 * (beam - beside));
  // It is the fog that shows it.
  expect(without).toBeLessThan(beside + 2);
});
