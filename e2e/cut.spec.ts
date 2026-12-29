// What is in the way of the room that the Warrior is in is not drawn, and its shadow stays (ADR
// 0012). The room `cut` is a hall with a gallery towards -x, and a second room behind a full wall
// towards +x.
import { expect, type JSHandle, type Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import type { Command, Point } from '../packages/sim/src/index';
import { brightness, openGame, spotsOf } from './game';
import { test } from './test';

/** Without what would carry the light of one place over another. */
const PLAIN = 'width=640&height=360&off=fog,bloom,occlusion';
/** The shot that stands him under the gallery of the hall. The list of what is off comes last. */
const UNDER = `shot=cut-under&${PLAIN}`;
const AT_THE_START = `room=cut&paused=1&seed=1&${PLAIN}`;
/** A dungeon is slow to draw in software: small shadows, and hard ones. */
const IN_A_DUNGEON = 'width=640&height=360&atlas=2048&off=soft,fog,bloom,occlusion';

const frame = (game: JSHandle<DebugHook>, tick: number): Promise<void> =>
  game.evaluate((hook, to) => hook.frame(to), tick);

const run = (game: JSHandle<DebugHook>, tick: number): Promise<void> =>
  game.evaluate((hook, to) => hook.run(to), tick);

const walk = (x: number, z: number): Command => ({
  kind: 'move',
  character: 0,
  x,
  z,
  pace: 'walk',
});

/** The flame of the torch that he leaves on the gallery, where it lies. */
const ITS_DROPPED_FLAME = { x: -10.63, y: 3.25, z: -2.78 };

const picture = (page: Page): Promise<Buffer> => page.locator('canvas').screenshot();

/** How bright the picture of the game is at each of these points. */
async function brightnessAt(
  page: Page,
  game: JSHandle<DebugHook>,
  points: readonly Point[],
): Promise<number[]> {
  const spots = await spotsOf(game, points);
  return brightness(page, await picture(page), spots, { side: 4, linear: false });
}

test('cuts the gallery over him while he stands under it, and leaves its shadow', async ({
  page,
}) => {
  // His helmet, under the gallery; floor under it that no flame reaches, behind the wall that
  // parts what is under it; floor before the gallery in the light; the flame of its torch.
  const HELMET = { x: -10.4, y: 1.65, z: -3 };
  const IN_ITS_SHADOW = { x: -9.8, y: 0, z: 4.5 };
  const BESIDE_IT = { x: -8, y: 0, z: -2.5 };
  const ITS_FLAME = { x: -11.35, y: 4.68, z: 4.5 };
  const lookAt = async (more: string) => {
    const game = await openGame(page, `${UNDER}${more}`);
    await game.evaluate((hook) => hook.frame(hook.tick));
    const [helmet = 0, shadow = 0, beside = 0, flame = 0] = await brightnessAt(page, game, [
      HELMET,
      IN_ITS_SHADOW,
      BESIDE_IT,
      ITS_FLAME,
    ]);
    const level = await game.evaluate(
      (hook, { x, z }) => hook.lightLevelAt(x, 0.01, z),
      IN_ITS_SHADOW,
    );
    return {
      helmet,
      shadow,
      beside,
      flame,
      level,
      casting: await game.evaluate((hook) => hook.casting()),
    };
  };

  const cut = await lookAt('');
  const whole = await lookAt(',cut');
  console.table({ cut: { ...cut, casting: 0 }, whole: { ...whole, casting: 0 } });

  // Whole, the gallery is all there is to see of him.
  expect(Math.abs(cut.helmet - whole.helmet)).toBeGreaterThan(10);
  // The torch above shines on nothing that the gallery kept from it: the boxes still cast, all.
  expect(cut.level).toBe(0);
  expect(cut.shadow).toBeLessThan(8);
  expect(Math.abs(cut.shadow - whole.shadow)).toBeLessThan(1);
  expect(cut.beside).toBeGreaterThan(30);
  expect(cut.casting).toEqual(whole.casting);
  // The torch of the gallery goes with its floor: no flame hangs in the air.
  expect(whole.flame).toBeGreaterThan(100);
  expect(cut.flame).toBeLessThan(30);
});

// The dungeon of seed 1 has a gallery hall, on its storey 1.
test('cuts the gallery of a gallery hall from over him, in a dungeon', async ({ page }) => {
  // His helmet, under the gallery, and floor of the hall before it.
  const HELMET = { x: 12, y: 4.65, z: -14 };
  const BEFORE_IT = { x: 12, y: 3, z: -10 };
  const lookAt = async (more: string) => {
    const game = await openGame(page, `shot=dungeon-under-gallery&${IN_A_DUNGEON}${more}`);
    await game.evaluate((hook) => hook.frame(hook.tick));
    const [helmet = 0, before = 0] = await brightnessAt(page, game, [HELMET, BEFORE_IT]);
    return { helmet, before, casting: await game.evaluate((hook) => hook.casting()) };
  };

  const cut = await lookAt('');
  const whole = await lookAt(',cut');
  console.table({ cut: { ...cut, casting: 0 }, whole: { ...whole, casting: 0 } });

  expect(Math.abs(cut.helmet - whole.helmet)).toBeGreaterThan(10);
  expect(Math.abs(cut.before - whole.before)).toBeLessThan(2);
  // Every box of the gallery still casts.
  expect(cut.casting).toEqual(whole.casting);
});

// Up the stair on to the gallery, where he lets his torch fall, and down again to under it: each
// command with the tick after which it is given.
const LEAVES_HIS_TORCH: readonly (readonly [number, Command])[] = [
  [0, walk(0.7415, -0.6709)],
  [64, walk(0.0288, -0.9996)],
  [73, walk(-1, -0.0026)],
  [204, walk(-0.5755, 0.8178)],
  [245, walk(0, 0)],
  [246, { kind: 'drop', character: 0 }],
  [277, walk(0.5621, -0.8271)],
  [317, walk(1, -0.0034)],
  [449, walk(0.0136, 0.9999)],
  [458, walk(-0.9871, 0.1598)],
  [614, walk(0, 0)],
];

test('cuts a torch that lies on the gallery with the gallery', async ({ page }) => {
  const lookAt = async (more: string) => {
    const game = await openGame(page, `room=cut&paused=1&seed=1&${PLAIN}${more}`);
    for (const [after, command] of LEAVES_HIS_TORCH) {
      await run(game, after);
      await game.evaluate((hook, told) => hook.play([told]), command);
    }
    await frame(game, 660);
    const { at, lies } = await game.evaluate((hook) => ({
      at: hook.state().characters[0]?.position,
      lies: hook.events().find((event) => event.kind === 'dropped')?.at,
    }));
    // His torch lies on the gallery, and he stands under it.
    expect([at?.y, lies?.y]).toEqual([0, 3]);
    const [flame = 0] = await brightnessAt(page, game, [ITS_DROPPED_FLAME]);
    return { flame, casting: await game.evaluate((hook) => hook.casting()) };
  };

  const cut = await lookAt('');
  const whole = await lookAt(',cut');
  console.table({ cut: cut.flame, whole: whole.flame });

  expect(whole.flame).toBeGreaterThan(100);
  expect(cut.flame).toBeLessThan(30);
  expect(cut.casting).toEqual(whole.casting);
});

test("shows what is behind the neighbour's wall from the middle of the hall", async ({ page }) => {
  // Floor of the hall that the full wall towards the camera stands before.
  const BEHIND_THE_WALL = { x: -0.8, y: 0, z: 1.5 };
  const lookAt = async (more: string): Promise<number> => {
    const game = await openGame(page, `${AT_THE_START}${more}`);
    await frame(game, 30);
    const [floor = 0] = await brightnessAt(page, game, [BEHIND_THE_WALL]);
    return floor;
  };

  const faded = await lookAt('');
  const whole = await lookAt(',cut');
  console.table({ faded, whole });

  expect(Math.abs(faded - whole)).toBeGreaterThan(10);
});

// The door from the hall is in the full wall of the neighbour, and is as faint as that.
test('draws the door of a faint wall as faint, and leaves its shadow', async ({ page }) => {
  // A place where only the door stands before the floor of the hall, in the light.
  const THE_DOOR = { x: 0.25, y: 1.2, z: -2 };
  const lookAt = async (more: string) => {
    const game = await openGame(page, `${AT_THE_START}${more}`);
    await frame(game, 30);
    const [door = 0] = await brightnessAt(page, game, [THE_DOOR]);
    return { door, casting: await game.evaluate((hook) => hook.casting()) };
  };

  const faint = await lookAt('');
  const whole = await lookAt(',cut');
  console.table({ faint: faint.door, whole: whole.door });

  // Whole, its near face is out of the light. Faint, what is behind it shows through.
  expect(whole.door).toBeLessThan(8);
  expect(faint.door).toBeGreaterThan(30);
  expect(faint.casting).toEqual(whole.casting);
});

test('draws the cut by its tick alone, whatever was drawn before', async ({ page }) => {
  // He walks under the gallery, and comes to its edge some 80 ticks on.
  const pictureAt = async (every: boolean): Promise<Buffer> => {
    const game = await openGame(page, `room=cut&paused=1&seed=1&${PLAIN}`);
    await game.evaluate((hook) =>
      hook.play([{ kind: 'move', character: 0, x: -1, z: 0, pace: 'walk' }]),
    );
    await run(game, 76);
    for (let tick = 77; tick < 88; tick++) await (every ? frame(game, tick) : run(game, tick));
    await frame(game, 88);
    return picture(page);
  };

  expect((await pictureAt(true)).equals(await pictureAt(false))).toBe(true);
});

// As for what hides somebody: the twins of a material keep the grain, which measuring turns off.
test('cuts nothing in a picture that is for measuring', async ({ page }) => {
  const pictureAt = async (more: string): Promise<Buffer> => {
    const game = await openGame(page, `${AT_THE_START}${more}&calibration=1`);
    await frame(game, 30);
    return picture(page);
  };

  expect((await pictureAt('')).equals(await pictureAt(',cut'))).toBe(true);
});
