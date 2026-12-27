// The Rogue's Snuff by his key and his mouse: with the cursor on a flame the circle lies under it,
// and the flame goes out (docs/design/combat.md, quenching).
import { expect } from '@playwright/test';

import { openGame, spotsOf } from './game';
import { test } from './test';

const WIDTH = 640;
const HEIGHT = 360;
const QUERY = `room=catacomb&class=rogue&width=${String(WIDTH)}&height=${String(HEIGHT)}&paused=1&seed=1&hud=1&off=soft,fog,bloom,occlusion`;

/** The flame of the brazier near the player's start, and its place among the lights of the room. */
const FLAME = { x: 4.2, y: 1.15, z: 5 };
const BRAZIER = 5;

test('puts out the flame that the cursor is on', async ({ page }) => {
  const game = await openGame(page, QUERY);
  const quenched = () =>
    game.evaluate((hook) => hook.events().filter(({ kind }) => kind === 'quenched'));
  const run = (tick: number) => game.evaluate((hook, to) => hook.run(to), tick);

  // The camera looks ahead by the cursor, so the flame moves under it: the cursor is put on it
  // again until both stand still.
  let tick = 0;
  for (let i = 0; i < 3; i++) {
    const [spot] = await spotsOf(game, [FLAME]);
    if (!spot) throw new Error('There is no flame to point at');
    await page.mouse.move(spot.x * WIDTH, spot.y * HEIGHT);
    tick += 40;
    await game.evaluate((hook, to) => hook.frame(to), tick);
  }
  await expect(page.locator('[data-skill="snuff"]')).toBeVisible();

  await page.keyboard.down('2');
  await run(tick + 30);
  const aim = await game.evaluate((hook) => hook.state().characters[0]?.intent.aim);
  expect(aim).toEqual({ x: FLAME.x, z: FLAME.z });
  // Held, it only shows where it would land.
  expect(await quenched()).toEqual([]);

  await page.keyboard.up('2');
  await run(tick + 90);

  expect(await quenched()).toMatchObject([{ character: 0, light: BRAZIER, noise: 0 }]);
  expect(await game.evaluate((hook) => hook.sounds())).toContain('quench');
});
