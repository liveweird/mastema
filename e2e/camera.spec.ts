// The camera that follows the Warrior, and what of the room fades so that he is not lost behind it.
// The room `fade` has two piers: he stands behind the first, a goblin behind the second.
import { expect, type JSHandle, type Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import type { Point } from '../packages/sim/src/index';
import { brightness, openGame, type Spot, spotsOf } from './game';
import { test } from './test';

const WARRIOR = 0;
/**
 * Without fog, bloom and occlusion, which would carry what a faded pier lets through over the rest
 * of the picture. The list of what is off comes last, so that a test can add to it.
 */
const FADE = 'room=fade&width=640&height=360&paused=1&seed=1&off=fog,bloom,occlusion';

const frame = (game: JSHandle<DebugHook>, tick: number): Promise<void> =>
  game.evaluate((hook, to) => hook.frame(to), tick);

const run = (game: JSHandle<DebugHook>, tick: number): Promise<void> =>
  game.evaluate((hook, to) => hook.run(to), tick);

const picture = (page: Page): Promise<Buffer> => page.locator('canvas').screenshot();

const warrior = (game: JSHandle<DebugHook>) =>
  game.evaluate((hook, id) => {
    const found = hook.state().characters[id];
    if (!found) throw new Error('There is no Warrior');
    return found;
  }, WARRIOR);

const spotOf = async (game: JSHandle<DebugHook>, point: Point): Promise<Spot> => {
  const [spot] = await spotsOf(game, [point]);
  if (!spot) throw new Error('The camera sees no such point');
  return spot;
};

test('shows the Warrior through the pier before him, and leaves its shadow', async ({ page }) => {
  // His helmet, behind the first pier; floor in that pier's shadow; floor beside it in the light,
  // where his own shadow does not reach.
  const HELMET = { x: -0.9, y: 1.65, z: -1.2 };
  const IN_ITS_SHADOW = { x: 1.6, y: 0, z: -0.7 };
  const BESIDE_IT = { x: 1.2, y: 0, z: -2.6 };
  const lookAt = async (more: string) => {
    const game = await openGame(page, `${FADE}${more}`);
    await frame(game, 30);
    const spots = await spotsOf(game, [HELMET, IN_ITS_SHADOW, BESIDE_IT]);
    const [helmet = 0, shadow = 0, beside = 0] = await brightness(
      page,
      await picture(page),
      spots,
      {
        side: 4,
        linear: false,
      },
    );
    const level = await game.evaluate(
      (hook, { x, z }) => hook.lightLevelAt(x, 0.01, z),
      IN_ITS_SHADOW,
    );
    return {
      helmet,
      shadow,
      beside,
      level,
      casting: await game.evaluate((hook) => hook.casting()),
    };
  };

  const faded = await lookAt('');
  const whole = await lookAt(',fade');
  console.table({ faded: { ...faded, casting: 0 }, whole: { ...whole, casting: 0 } });

  // Whole, the pier is all there is to see of him: its stone in the shadow of the torch.
  expect(Math.abs(faded.helmet - whole.helmet)).toBeGreaterThan(10);
  // The level behind it is 0 and stays dark: the boxes still cast, all of them.
  expect(faded.level).toBe(0);
  expect(faded.shadow).toBeLessThan(8);
  expect(Math.abs(faded.shadow - whole.shadow)).toBeLessThan(1);
  expect(faded.beside).toBeGreaterThan(30);
  expect(faded.casting).toEqual(whole.casting);
});

// The pillars of the duel room are boxes drawn as stone, which cast their own shadows.
test('fades a pillar of stone that hides him, and leaves its shadow', async ({ page }) => {
  // Floor in the shadow of the pillar at (-2, 3), and floor beside it in the light of the torch.
  const IN_ITS_SHADOW = { x: -0.6, y: 0, z: 3.1 };
  const BESIDE_IT = { x: -0.6, y: 0, z: 1.4 };
  const lookAt = async (off: string) => {
    const game = await openGame(
      page,
      `room=duel&width=640&height=360&paused=1&seed=1&off=fog,bloom,occlusion${off}`,
    );
    // Across the room, to the far side of that pillar as the camera sees it.
    await game.evaluate((hook) =>
      hook.play([{ kind: 'move', character: 0, x: -9.9, z: 1.8, pace: 'walk' }]),
    );
    await run(game, 182);
    await game.evaluate((hook) =>
      hook.play([{ kind: 'move', character: 0, x: 0, z: 0, pace: 'walk' }]),
    );
    await frame(game, 230);
    const { x, z } = (await warrior(game)).position;
    const spots = await spotsOf(game, [{ x, y: 1.65, z }, IN_ITS_SHADOW, BESIDE_IT]);
    const [helmet = 0, shadow = 0, beside = 0] = await brightness(
      page,
      await picture(page),
      spots,
      {
        side: 4,
        linear: false,
      },
    );
    return { helmet, shadow, beside };
  };

  const faded = await lookAt('');
  const whole = await lookAt(',fade');
  console.table({ faded, whole });

  expect(Math.abs(faded.helmet - whole.helmet)).toBeGreaterThan(10);
  expect(Math.abs(faded.shadow - whole.shadow)).toBeLessThan(1);
  expect(faded.shadow).toBeLessThan(faded.beside / 2);
});

/** The part of the picture that shows the second pier above the height of a body. */
async function ofTheSecondPier(page: Page, game: JSHandle<DebugHook>): Promise<Buffer> {
  const [left, right] = await spotsOf(game, [
    { x: -4.4, y: 3.4, z: 0 },
    { x: -3.6, y: 1.6, z: 0.3 },
  ]);
  const box = await page.locator('canvas').boundingBox();
  if (!left || !right || !box) throw new Error('The pier is not to be seen');
  return page.screenshot({
    clip: {
      x: Math.round(Math.min(left.x, right.x) * box.width),
      y: Math.round(left.y * box.height),
      width: Math.round(Math.abs(right.x - left.x) * box.width),
      height: Math.round((right.y - left.y) * box.height),
    },
  });
}

test('leaves whole what stands before a goblin that he does not see', async ({ page }) => {
  /** The second pier before he has turned round, and once he has. */
  const lookAt = async (more: string): Promise<[Buffer, Buffer]> => {
    const game = await openGame(page, `${FADE}${more}`);
    await frame(game, 30);
    const before = await ofTheSecondPier(page, game);
    await game.evaluate((hook) => hook.play([{ kind: 'aim', character: 0, x: -60, z: -1.2 }]));
    await frame(game, 70);
    return [before, await ofTheSecondPier(page, game)];
  };

  const [unseen, seen] = await lookAt('');
  const [never, always] = await lookAt(',fade');

  expect(unseen.equals(never)).toBe(true);
  expect(seen.equals(always)).toBe(false);
});

test('draws a fade and a moving camera by their tick alone, whatever was drawn before', async ({
  page,
}) => {
  const pictureAt = async (every: boolean): Promise<Buffer> => {
    const game = await openGame(page, FADE);
    await page.mouse.move(600, 40);
    for (let tick = 1; tick < 6; tick++) await (every ? frame(game, tick) : run(game, tick));
    await frame(game, 6);
    return picture(page);
  };

  expect((await pictureAt(true)).equals(await pictureAt(false))).toBe(true);
});

test('looks ahead to the cursor, and aims at what is under it while it moves', async ({ page }) => {
  const game = await openGame(page, 'room=duel&width=640&height=360&paused=1&seed=1');
  const feet = async (): Promise<Spot> => spotOf(game, (await warrior(game)).position);
  /** The spot of the picture, as it was drawn last, where the Warrior aims. */
  const aimed = async (): Promise<Spot> => {
    const { aim } = (await warrior(game)).intent;
    return spotOf(game, { x: aim.x, y: 0, z: aim.z });
  };
  const expectAtCursor = async (): Promise<void> => {
    const { x, y } = await aimed();
    expect(x).toBeCloseTo(0.9, 6);
    expect(y).toBeCloseTo(0.5, 6);
  };
  await frame(game, 30);
  expect((await feet()).x).toBeCloseTo(0.5, 9);

  // Near the right edge of a 640 by 360 window.
  await page.mouse.move(576, 180);
  // While the camera is on its way: the tick after a frame aims through the camera of that frame.
  const way: number[] = [];
  for (const tick of [32, 35, 39]) {
    await frame(game, tick);
    way.push((await feet()).x);
    await run(game, tick + 1);
    await expectAtCursor();
  }
  expect(way[0]).toBeGreaterThan((way[1] ?? 1) + 0.005);
  expect(way[1]).toBeGreaterThan((way[2] ?? 1) + 0.005);

  // At rest long before.
  await frame(game, 150);

  // He is drawn left of the middle, by as much of 2.5 m as the cursor is to the side.
  const { x, y } = await feet();
  expect(x).toBeGreaterThan(0.38);
  expect(x).toBeLessThan(0.44);
  expect(y).toBeCloseTo(0.5, 6);
  await expectAtCursor();
});

test('does not look ahead to a mouse that is over the debug panel', async ({ page }) => {
  const game = await openGame(page, 'room=duel&width=640&height=360&paused=1&seed=1');
  await page.keyboard.press('Backquote');
  const title = page.getByText('Mastema tuning');
  await expect(title).toBeVisible();

  await title.hover();
  await frame(game, 60);

  expect((await spotOf(game, (await warrior(game)).position)).x).toBeCloseTo(0.5, 6);
});

// The twins that a faded thing is drawn with keep the grain of the stone, which measuring turns off.
test('fades nothing in a picture that is for measuring', async ({ page }) => {
  const pictureAt = async (more: string): Promise<Buffer> => {
    const game = await openGame(page, `${FADE}${more}&calibration=1`);
    await frame(game, 30);
    return picture(page);
  };

  expect((await pictureAt('')).equals(await pictureAt(',fade'))).toBe(true);
});
