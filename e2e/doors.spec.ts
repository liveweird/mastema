import { expect, type JSHandle, type Page } from '@playwright/test';

import { SHOTS } from '../apps/game/src/debug/shots';
import type { DebugHook } from '../apps/game/src/debug-hook';
import type { Command } from '../packages/sim/src/index';
import { brightness, openGame, spotsOf } from './game';
import { test } from './test';

// Doors in the picture (docs/milestones/m4-doors.md, slice 17a): `?room=doors`, where the Warrior
// starts with the door in his hand. Nothing here is compared with a kept picture.

// Without the soft shadows, which are slow on SwiftShader and say nothing of the door.
const QUERY = 'width=640&height=360&paused=1&seed=1&off=soft';
const WARRIOR = 0;
/** The box of the doorway that has the door, in content/rooms/doors.json. */
const DOORWAY = { centre: { x: 0.1, y: 1.35, z: -3 }, size: { x: 0.3, y: 3.3, z: 2.1 } };
/** Before the door, where the brazier's light falls through it. */
const BEFORE_IT = { x: 2.5, y: 0.01, z: -3 };
/** After this many ticks the door that he works from the start is open, its leaves at rest. */
const OPEN_BY = 60;

/** Has the Warrior work the door, from where he stands. */
const work = (game: JSHandle<DebugHook>): Promise<void> =>
  game.evaluate((hook, id) => hook.play([{ kind: 'interact', character: id }]), WARRIOR);

const frame = (game: JSHandle<DebugHook>, tick: number): Promise<void> =>
  game.evaluate((hook, to) => hook.frame(to), tick);

/** Whether the shadow of the door is among all that casts one. */
const doorCasts = (game: JSHandle<DebugHook>): Promise<boolean> =>
  game.evaluate(
    (hook, door) =>
      (hook.casting() ?? []).some(
        ({ centre, size }) =>
          Math.hypot(centre.x - door.centre.x, centre.z - door.centre.z) < 0.01 &&
          Math.abs(size.x - door.size.x) < 0.01 &&
          Math.abs(size.y - door.size.y) < 0.01 &&
          Math.abs(size.z - door.size.z) < 0.01,
      ),
    DOORWAY,
  );

test('a shut door casts and an open one does not', async ({ page }) => {
  const game = await openGame(page, `room=doors&${QUERY}`);
  await frame(game, 1);
  const shut = await doorCasts(game);

  await work(game);
  await frame(game, OPEN_BY);

  expect(shut).toBe(true);
  expect(await doorCasts(game)).toBe(false);
});

/** What the floor before the door shows at tick `OPEN_BY`, and how light it is there. */
async function beforeTheDoor(page: Page, open: boolean): Promise<{ level: number; shows: number }> {
  const game = await openGame(page, `room=doors&${QUERY}&calibration=1`);
  if (open) await work(game);
  // The same tick either way, on which the flames flicker alike.
  await frame(game, OPEN_BY);
  expect(await game.evaluate((hook) => hook.doors())).toEqual([
    { shut: !open, share: open ? 1 : 0 },
  ]);
  const level = await game.evaluate((hook, { x, y, z }) => hook.lightLevelAt(x, y, z), BEFORE_IT);
  const picture = await page.locator('canvas').screenshot();
  const [shows = 0] = await brightness(page, picture, await spotsOf(game, [BEFORE_IT]), {
    side: 3,
    linear: true,
  });
  return { level, shows };
}

test('the picture before the door follows the light level, shut and open', async ({ page }) => {
  const shut = await beforeTheDoor(page, false);
  const open = await beforeTheDoor(page, true);
  console.log(`before the door: ${JSON.stringify({ shut, open })}`);

  expect(open.level, 'the light level there').toBeGreaterThan(shut.level + 0.03);
  // His torch lights the spot too, so it is bright either way, and brighter once the door is open.
  expect(open.shows).toBeGreaterThan(shut.shows * 1.05);
});

/** The sounds of a door that the player has heard: the goblin may be heard too. */
const heardOfDoors = async (game: JSHandle<DebugHook>): Promise<string[]> =>
  (await game.evaluate((hook) => hook.sounds())).filter((name) => name.startsWith('door'));

test('the door is heard when it opens, and when it shuts', async ({ page }) => {
  const game = await openGame(page, `room=doors&${QUERY}`);

  await work(game);
  await frame(game, OPEN_BY);
  expect(await heardOfDoors(game)).toEqual(['doorOpen']);

  await work(game);
  await frame(game, 2 * OPEN_BY);
  expect(await heardOfDoors(game)).toEqual(['doorOpen', 'doorShut']);
});

// Not paused: a paused game leaves the line of F empty, for text would end up in kept pictures.
test('F is offered at the door, and the door opens', async ({ page }) => {
  const game = await openGame(page, 'room=doors&width=640&height=360&seed=1&off=soft&hud=1');
  const words = page.locator('#vitals .hand span');
  await expect(words).toHaveText('Open the door');

  await page.keyboard.press('f');

  await expect(words).toHaveText('Shut the door');
  await expect
    .poll(() => game.evaluate((hook) => hook.doors()))
    .toEqual([{ shut: false, share: 1 }]);
});

test('the leaves are half drawn back half way through the slide', async ({ page }) => {
  const game = await openGame(page, `room=doors&${QUERY}`);
  await work(game);
  // A work of the hand takes half a second, and the door changes on the tick on which it is done.
  await frame(game, 31);
  const since = await game.evaluate(
    (hook) => hook.events().find(({ kind }) => kind === 'opened')?.tick,
  );
  if (since === undefined) throw new Error('The door has not opened');

  // The slide is 15 ticks long.
  await frame(game, since + 8);

  const [door] = (await game.evaluate((hook) => hook.doors())) ?? [];
  expect(door?.shut).toBe(false);
  expect(door?.share).toBeCloseTo(8 / 15, 9);
});

/** A spot of the floor on either side of the door, which the fire of the door reaches. */
const BOTH_SIDES = [
  { x: 2.2, y: 0.01, z: -4.4 },
  { x: -3, y: 0.01, z: -4.4 },
];
/** He walks away from the door with his torch, so that it is its own fire that lights the spots. */
const AWAY: Command = { kind: 'move', character: WARRIOR, x: 4.6, z: 6, pace: 'walk' };
const STOP: Command = { kind: 'move', character: WARRIOR, x: 0, z: 0, pace: 'walk' };
const LEAVES_AT = 75;
const STANDS_AT = 215;

/** The light level at both spots, and what the picture shows there, once he has walked away. */
async function atBothSides(page: Page, alight: boolean) {
  const shot = SHOTS['doors-burning'];
  if (!shot) throw new Error('There is no shot doors-burning');
  const game = await openGame(page, `room=doors&${QUERY}&calibration=1`);
  const script = [
    ...(alight ? shot.script : []),
    { at: LEAVES_AT, command: AWAY },
    { at: STANDS_AT, command: STOP },
  ];
  await game.evaluate(async (hook, lines) => {
    for (const { at, command } of lines) {
      await hook.run(at);
      await hook.play([command]);
    }
  }, script);
  await frame(game, STANDS_AT + 5);
  const levels = await game.evaluate(
    (hook, spots) => spots.map(({ x, y, z }) => hook.lightLevelAt(x, y, z)),
    BOTH_SIDES,
  );
  const shows = await brightness(
    page,
    await page.locator('canvas').screenshot(),
    await spotsOf(game, BOTH_SIDES),
    { side: 3, linear: true },
  );
  const stage = await game.evaluate((hook) => hook.doors()?.[0]?.fire?.stage);
  return { levels, shows, stage, casts: await doorCasts(game) };
}

// The light of its fire comes through it into both rooms, and it casts no shadow while it burns.
test('the floor on both sides of a burning door is lit, by the light level and in the picture', async ({
  page,
}) => {
  const shut = await atBothSides(page, false);
  const burning = await atBothSides(page, true);
  console.log(`both sides of the door: ${JSON.stringify({ shut, burning })}`);

  expect([shut.stage, shut.casts]).toEqual([undefined, true]);
  expect([burning.stage, burning.casts]).toEqual(['burning', false]);
  for (const [side, name] of ['near', 'far'].entries()) {
    expect(burning.levels[side] ?? 0, `the light level on the ${name} side`).toBeGreaterThan(
      (shut.levels[side] ?? 0) + 0.05,
    );
    expect(burning.shows[side] ?? 0, `the picture on the ${name} side`).toBeGreaterThan(
      (shut.shows[side] ?? 0) * 1.1,
    );
  }
});
