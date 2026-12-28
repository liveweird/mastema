import { expect, type JSHandle } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import { brightness, openGame, spotsOf } from './game';
import { test } from './test';

/** The Warrior's id in the duel room. */
const WARRIOR = 0;
/** The pillar stands at (1, −1.5) and is 1.2 m square. */
const PILLAR = { east: 1.6, north: -2.1, south: -0.9 };

const warrior = (game: JSHandle<DebugHook>) =>
  game.evaluate((hook, id) => {
    const found = hook.state().characters[id];
    if (!found) throw new Error('There is no Warrior');
    return found;
  }, WARRIOR);

test('walks into the pillar and stops beside it, the same way after a reload', async ({ page }) => {
  // From where he starts, towards the middle of the pillar.
  const walkIntoThePillar = async (game: JSHandle<DebugHook>): Promise<number> => {
    await game.evaluate(async (hook, id) => {
      await hook.play([{ kind: 'move', character: id, x: -6, z: -1.5, pace: 'walk' }]);
      await hook.run(150);
    }, WARRIOR);
    return game.evaluate((hook) => hook.hash());
  };

  // Nothing here looks at the picture, so it is as small as can be.
  const query = 'width=160&height=90&paused=1&seed=1';
  const first = await openGame(page, query);
  const hash = await walkIntoThePillar(first);

  const { position } = await warrior(first);
  // His radius and 1 cm from its side.
  expect(position.x).toBeCloseTo(PILLAR.east + 0.41, 3);
  expect(position.z).toBeGreaterThan(PILLAR.north);
  expect(position.z).toBeLessThan(PILLAR.south);

  const again = await openGame(page, query);

  expect(await walkIntoThePillar(again)).toBe(hash);
});

test('walks by the keys, turns to the cursor and stops when the window loses focus', async ({
  page,
}) => {
  const game = await openGame(page, 'width=320&height=180&paused=1&seed=1');
  const at = async (tick: number) => {
    await game.evaluate((hook, to) => hook.run(to), tick);
    return warrior(game);
  };

  // Right of the middle of the picture, where the Warrior is.
  await page.mouse.move(520, 180);
  await page.keyboard.down('KeyW');
  const walked = await at(60);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const released = await at(61);
  const later = await at(90);
  // A tap between two ticks still moves him, for one tick.
  await page.keyboard.press('KeyD');
  const tapped = await at(91);
  const after = await at(120);

  // Up the screen is towards −x and −z, 3.3 m in a second.
  expect(walked.position.x).toBeLessThan(7 - 1.7);
  expect(walked.position.z).toBeLessThan(-2.2);
  // The right of the screen is towards +x and −z.
  expect(walked.facing.x).toBeCloseTo(0.8, 1);
  expect(walked.facing.z).toBeCloseTo(-0.6, 1);
  expect(released.intent.move).toEqual({ x: 0, z: 0 });
  expect(later.position).toEqual(released.position);
  expect(tapped.position.x).toBeGreaterThan(later.position.x);
  expect(after.position).toEqual(tapped.position);

  // The camera has followed him and looks ahead to the cursor, right of the middle. So he is drawn
  // a little left of the middle, glowing in the dark.
  await game.evaluate((hook) => hook.frame(120));
  const { x, z } = after.position;
  const [feet = { x: 0, y: 0 }, chest = { x: 0, y: 0 }] = await spotsOf(game, [
    { x, y: 0, z },
    { x, y: 1, z },
  ]);
  expect(feet.x).toBeCloseTo(0.43, 1);
  expect(feet.y).toBeCloseTo(0.5, 2);
  const picture = await page.locator('canvas').screenshot();
  const [him = 0, beside = 0] = await brightness(page, picture, [
    chest,
    { x: chest.x + 0.12, y: chest.y },
  ]);
  expect(him).toBeGreaterThan(beside + 8);
});

test('begins the fight only when its first frames are done', async ({ page }) => {
  await page.goto('/?width=160&height=90');
  await page.waitForFunction(() => window.__mastema !== undefined);

  const tick = await page.evaluate(async () => {
    await window.__mastema?.ready;
    return window.__mastema?.tick;
  });
  expect(tick).toBe(0);

  await expect(page.locator('#loading')).toBeHidden();
  await page.waitForFunction(() => (window.__mastema?.tick ?? 0) > 0);
});

test('walks and says the tick when it is not paused', async ({ page }) => {
  await page.goto('/?width=160&height=90&readout=1');
  await page.waitForFunction(() => window.__mastema !== undefined);

  await page.keyboard.down('KeyW');

  await page.waitForFunction((id) => {
    const x = window.__mastema?.state().characters[id]?.position.x;
    return x !== undefined && x < 6.5;
  }, WARRIOR);
  await expect(page.locator('#readout')).toHaveText(/^tick \d+ \| \d+\.\d ms a frame, /);
});
