// The Rogue's Snuff by his key and his mouse: with the cursor on a flame the circle lies under it,
// and the flame goes out, of a light or of a thing that burns (docs/design/combat.md, quenching).
import { expect } from '@playwright/test';

import type { Command } from '../packages/sim/src/index';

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

/** The barrel of the pile in the room of fire: its place among the things, and its flame. */
const PILE_BARREL = 10;
const ITS_FLAME = { x: 5.2, y: 1.6, z: 1.9 };

test('puts out the barrel that the cursor is on', async ({ page }) => {
  test.setTimeout(300_000);
  const game = await openGame(page, QUERY.replace('room=catacomb', 'room=fire'));
  const run = (tick: number) => game.evaluate((hook, to) => hook.run(to), tick);
  const draw = (tick: number) => game.evaluate((hook, to) => hook.frame(to), tick);
  /** As it was last drawn. */
  const barrel = () => game.evaluate((hook, at) => hook.burnables()?.[at]?.stage, PILE_BARREL);
  const play = (command: Command) => game.evaluate((hook, one) => hook.play([one]), command);

  // He lights his torch at the one on the wall, throws it into the pile, and waits for the barrel to
  // catch by the heat of the crate beside it.
  await play({ kind: 'interact', character: 0 });
  await run(120);
  await play({ kind: 'aim', character: 0, x: 4, z: 0.7 });
  await play({ kind: 'throw', character: 0 });
  await draw(380);
  expect(await barrel()).toBe('burning');

  // As for a flame of a light: the camera looks ahead by the cursor.
  let tick = 380;
  for (let i = 0; i < 3; i++) {
    const [spot] = await spotsOf(game, [ITS_FLAME]);
    if (!spot) throw new Error('There is no flame to point at');
    await page.mouse.move(spot.x * WIDTH, spot.y * HEIGHT);
    tick += 40;
    await draw(tick);
  }
  await page.keyboard.down('2');
  await draw(tick + 30);
  const aim = await game.evaluate((hook) => hook.state().characters[0]?.intent.aim);
  expect(aim).toEqual({ x: ITS_FLAME.x, z: ITS_FLAME.z });
  // Held, it only shows where it would land.
  expect(await barrel()).toBe('burning');

  await page.keyboard.up('2');
  await run(tick + 90);
  await draw(tick + 90);

  expect(await barrel()).toBe('whole');
  expect(await game.evaluate((hook) => hook.sounds())).toContain('quench');
});
