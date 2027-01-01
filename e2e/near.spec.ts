// What a frame draws, counted from WebGPU itself (e2e/draws.ts): the savings that leave the picture
// as it is, and the ceiling of a frame (docs/adr/0007). A picture is compared within one load: two
// loads may differ in a few pixels.
import { expect, type JSHandle, type Page } from '@playwright/test';

import { SHOTS } from '../apps/game/src/debug/shots';
import type { DebugHook } from '../apps/game/src/debug-hook';
import type { Command } from '../packages/sim/src/index';
import { countDraws, countFrame, type Frame } from './draws';
import { openGame, spotsOf } from './game';
import { canvasOf, open, openPanel } from './panel';
import { test } from './test';

const SIZE = 'width=640&height=360';
/** A dungeon is slow to draw in software: small shadows, and hard ones. */
const QUICK = `${SIZE}&atlas=2048&off=soft`;

/** The most draw calls that a frame may take. Only the owner raises it. */
const CEILING = 2000;
/** The camera as far off as a player can have it, where a frame shows the most. */
const FARTHEST = 'zoom=130';

/** Without what spreads the light of one place over another. */
const APART = `${SIZE}&atlas=2048&off=soft,fog,bloom,occlusion`;
/**
 * Where the way of `dungeon-nave` goes through the doorway from a passage into the crossing before
 * the pit, along z. Behind it the gallery hall comes and goes.
 */
const THE_DOORWAY = 0;
/**
 * The ticks on which much is on its way, after he has crossed a doorway: the second for which a room
 * is still drawn after it was last near, and the 0.2 s of its fade.
 */
const AFTER_A_DOORWAY = 72;

const tickOf = (shot: string): number => {
  const found = SHOTS[shot];
  if (!found) throw new Error(`There is no shot ${shot}`);
  return found.tick;
};

/** What casts, to the millimetre and in an order of its own: the two ways tell it in two orders. */
const castersOf = async (game: JSHandle<DebugHook>): Promise<string[]> =>
  ((await game.evaluate((hook) => hook.casting())) ?? [])
    .map(({ centre, size }) =>
      [centre.x, centre.y, centre.z, size.x, size.y, size.z]
        // The added part keeps a half of a millimetre from falling either way.
        .map((metres) => Math.round(metres * 1000 + 0.1))
        .join(' '),
    )
    .sort();

/** What a frame of this tick draws, what it looks like and what casts in it. */
const lookAt = async (page: Page, game: JSHandle<DebugHook>, tick: number) => ({
  frame: await countFrame(page, game, tick),
  picture: await canvasOf(page, game),
  casting: await castersOf(game),
});

const tableOf = (frames: Readonly<Record<string, Frame>>): void => {
  console.table(
    Object.fromEntries(
      Object.entries(frames).map(([name, { shadows, depth, scene, after, all }]) => [
        name,
        {
          shadows: shadows.draws,
          depth: depth.draws,
          scene: scene.draws,
          after: after.draws,
          all: all.draws,
          triangles: all.triangles,
        },
      ]),
    ),
  );
};

test('casts the same shadows from one mesh for each area', async ({ page }) => {
  test.setTimeout(180_000);
  await countDraws(page);
  const tick = tickOf('dungeon-pit');
  const game = await openPanel(page, `shot=dungeon-pit&${QUICK}`, tick);
  await open(page, 'Picture');
  const merged = page.getByRole('checkbox', { name: 'merged' });

  await expect(merged).toBeChecked();
  const together = await lookAt(page, game, tick);
  await merged.click();
  const apart = await lookAt(page, game, tick);
  tableOf({ together: together.frame, apart: apart.frame });

  expect(apart.picture.equals(together.picture), 'the same picture, to the byte').toBe(true);
  expect(together.frame.shadows.draws).toBeGreaterThan(0);
  expect(apart.frame.shadows.draws).toBeGreaterThanOrEqual(3 * together.frame.shadows.draws);
  // Nothing of what the camera draws turns on it.
  expect([apart.frame.depth, apart.frame.scene]).toEqual([
    together.frame.depth,
    together.frame.scene,
  ]);
  expect(together.casting.length).toBeGreaterThan(100);
  expect(apart.casting).toEqual(together.casting);
});

test('casts each box by itself from the first frame where the address asks for it', async ({
  page,
}) => {
  await countDraws(page);
  const tick = 1;
  const game = await openPanel(page, `room=bay&paused=1&seed=1&${SIZE}&off=soft,merged`, tick);
  await open(page, 'Picture');
  const merged = page.getByRole('checkbox', { name: 'merged' });

  await expect(merged).not.toBeChecked();
  const apart = await countFrame(page, game, tick);
  await merged.click();
  const together = await countFrame(page, game, tick);

  expect(together.shadows.draws).toBeGreaterThan(0);
  expect(apart.shadows.draws).toBeGreaterThan(2 * together.shadows.draws);
});

test('draws the same picture without what is fully cut', async ({ page }) => {
  test.setTimeout(180_000);
  await countDraws(page);
  const tick = tickOf('dungeon-start');
  const game = await openPanel(page, `shot=dungeon-start&${QUICK}`, tick);
  await open(page, 'Picture');
  const skipped = page.getByRole('checkbox', { name: 'skipped' });

  await expect(skipped).toBeChecked();
  const without = await lookAt(page, game, tick);
  await skipped.click();
  const drawn = await lookAt(page, game, tick);
  await skipped.click();
  const again = await lookAt(page, game, tick);
  tableOf({ without: without.frame, drawn: drawn.frame });

  expect(drawn.picture.equals(without.picture), 'the same picture, to the byte').toBe(true);
  for (const pass of ['depth', 'scene'] as const) {
    expect(without.frame[pass].draws, pass).toBeGreaterThan(0);
    expect(without.frame[pass].draws, pass).toBeLessThan(drawn.frame[pass].draws);
  }
  // What casts is drawn either way.
  expect(without.frame.shadows).toEqual(drawn.frame.shadows);
  expect(without.casting.length).toBeGreaterThan(100);
  expect(drawn.casting).toEqual(without.casting);
  // Switched back on while the game is paused, it takes effect at once.
  expect(again.frame).toEqual(without.frame);
  expect(again.picture.equals(without.picture)).toBe(true);
});

test('draws the same picture with the pieces that repeat as one call', async ({ page }) => {
  test.setTimeout(180_000);
  await countDraws(page);
  const tick = tickOf('dungeon-under-gallery');
  const game = await openPanel(page, `shot=dungeon-under-gallery&${QUICK}`, tick);
  await open(page, 'Picture');
  const instanced = page.getByRole('checkbox', { name: 'instanced' });

  await expect(instanced).toBeChecked();
  const together = await lookAt(page, game, tick);
  await instanced.click();
  const apart = await lookAt(page, game, tick);
  await instanced.click();
  const again = await lookAt(page, game, tick);
  tableOf({ together: together.frame, apart: apart.frame });

  expect(apart.picture.equals(together.picture), 'the same picture, to the byte').toBe(true);
  for (const pass of ['depth', 'scene'] as const) {
    expect(together.frame[pass].draws, pass).toBeGreaterThan(0);
    expect(together.frame[pass].draws, pass).toBeLessThan(0.75 * apart.frame[pass].draws);
  }
  // No model casts a shadow: the boxes do.
  expect(together.frame.shadows).toEqual(apart.frame.shadows);
  expect(together.casting.length).toBeGreaterThan(100);
  expect(apart.casting).toEqual(together.casting);
  // Switched back on while the game is paused, it takes effect at once.
  expect(again.frame).toEqual(together.frame);
  expect(again.picture.equals(together.picture)).toBe(true);
});

test('draws the same picture about him without the far rooms', async ({ page }) => {
  test.setTimeout(300_000);
  await countDraws(page);
  const tick = tickOf('dungeon-pit');
  const game = await openPanel(page, `shot=dungeon-pit&${APART}`, tick);
  await open(page, 'Picture');
  const far = page.getByRole('checkbox', { name: 'far', exact: true });
  /** The part of the canvas about him, which no far room reaches. */
  const aboutHim = async (): Promise<Buffer> => {
    const [spot] = await spotsOf(game, [{ x: 22, y: 1, z: 9 }]);
    if (!spot) throw new Error('He is not on the screen');
    const side = 64;
    await page.keyboard.press('Backquote');
    await game.evaluate((hook) => hook.frame(hook.tick));
    const picture = await page.screenshot({
      clip: { x: spot.x * 640 - side / 2, y: spot.y * 360 - side / 2, width: side, height: side },
    });
    await page.keyboard.press('Backquote');
    return picture;
  };

  /** What a frame is without the far rooms, with them, and without them again. */
  const bothWays = async () => {
    const without = await lookAt(page, game, tick);
    const nearWithout = await aboutHim();
    await far.click();
    const drawn = await lookAt(page, game, tick);
    const nearDrawn = await aboutHim();
    await far.click();
    const again = await lookAt(page, game, tick);
    return { without, drawn, again, nearWithout, nearDrawn };
  };

  await expect(far).toBeChecked();
  const plain = await bothWays();
  // The pass before the picture, which only occlusion brings here.
  await page.getByRole('checkbox', { name: 'occlusion' }).click();
  const deep = await bothWays();
  tableOf({ without: deep.without.frame, drawn: deep.drawn.frame });

  expect(plain.nearWithout.equals(plain.nearDrawn), 'the same picture about him').toBe(true);
  for (const [{ without, drawn }, pass] of [
    [plain, 'scene'],
    [deep, 'scene'],
    [deep, 'depth'],
  ] as const) {
    expect(without.frame[pass].draws, pass).toBeGreaterThan(0);
    expect(without.frame[pass].draws, pass).toBeLessThan(drawn.frame[pass].draws);
    expect(without.frame[pass].triangles, pass).toBeLessThan(drawn.frame[pass].triangles);
  }
  // What casts is drawn either way.
  expect(plain.without.frame.shadows).toEqual(plain.drawn.frame.shadows);
  expect(plain.without.casting.length).toBeGreaterThan(100);
  expect(plain.drawn.casting).toEqual(plain.without.casting);
  // Switched back on while the game is paused, it takes effect at once.
  expect(plain.again.frame).toEqual(plain.without.frame);
  expect(plain.again.picture.equals(plain.without.picture)).toBe(true);
});

// While rooms come and go, each part of them is drawn by itself: the groups are of whole parts.
test('draws no frame over 2,000 calls while rooms come and go behind a doorway', async ({
  page,
}) => {
  test.setTimeout(900_000);
  await countDraws(page);
  const way = SHOTS['dungeon-nave'];
  if (!way) throw new Error('There is no shot dungeon-nave');
  // The way of the shot, but with the guards awake: a shot is at its last tick as it opens.
  const game = await openGame(page, `dungeon=1&seed=1&paused=1&${FARTHEST}&${QUICK}`);
  let told = 0;
  const run = (to: number): Promise<void> => game.evaluate((hook, tick) => hook.run(tick), to);
  /** Gives what the shot says before this tick. A command acts on the tick after it is given. */
  const tell = async (before: number): Promise<void> => {
    for (let next = way.script[told]; next && next.at < before; next = way.script[++told]) {
      await run(next.at);
      await game.evaluate((hook, command) => hook.play([command]), next.command);
    }
  };
  const alongZ = (): Promise<number> =>
    game.evaluate((hook) => hook.state().characters[0]?.position.z ?? Number.NaN);
  // By ten ticks at a time until he is short of it by less than a metre, and then tick by tick.
  let crossed = 0;
  for (let z = await alongZ(); z < THE_DOORWAY; z = await alongZ()) {
    crossed += z < THE_DOORWAY - 1 ? 10 : 1;
    await tell(crossed);
    await run(crossed);
  }

  const calls: number[] = [];
  for (let tick = crossed + 1; tick <= crossed + AFTER_A_DOORWAY; tick++) {
    await tell(tick);
    calls.push((await countFrame(page, game, tick)).all.draws);
  }

  console.log(
    `crossed on tick ${String(crossed)}: ${String(Math.min(...calls))} to ${String(Math.max(...calls))} calls`,
  );
  expect(crossed).toBeLessThan(way.tick);
  expect(Math.min(...calls)).toBeGreaterThan(0);
  expect(Math.max(...calls)).toBeLessThanOrEqual(CEILING);
});

/**
 * Walks the Warrior of `three-skirmishers` at the goblins until he sees all of them and all of them
 * have noticed him, and gives the tick.
 */
const untilAllNotice = (game: JSHandle<DebugHook>): Promise<number> =>
  game.evaluate(async (hook) => {
    const goblins = [1, 2, 3];
    const noticed = (id: number): boolean =>
      (hook.state().characters[id]?.senses.others[0]?.stage ?? 'unaware') !== 'unaware';
    // `shown` tells of the last frame.
    const seen = (id: number): boolean => hook.shown()?.[id]?.share === 1;
    while (!goblins.every(noticed) || !goblins.every(seen)) {
      if (hook.tick > 600) throw new Error('He never saw all of them after they had noticed him');
      await hook.play([{ kind: 'move', character: 0, x: -1, z: 0, pace: 'walk' }]);
      // Only what the loop has to look at is drawn.
      await (goblins.every(noticed) ? hook.frame(hook.tick + 1) : hook.run(hook.tick + 1));
    }
    return hook.tick;
  });

// That the marks are drawn at all, which only a GPU can tell. A dungeon would not do: a lamp that
// moves there takes an enemy out of his sight, and its mark with it.
test('draws the threat marks of all enemies in one call, unless switched off', async ({ page }) => {
  test.setTimeout(180_000);
  await countDraws(page);
  const game = await openPanel(page, `fight=three-skirmishers&seed=1&paused=1&${QUICK}`, 1);
  const tick = await untilAllNotice(game);
  await open(page, 'Picture');
  const noticed = page.getByRole('checkbox', { name: 'noticed' });

  await expect(noticed).toBeChecked();
  const marked = await countFrame(page, game, tick);
  await noticed.click();
  const bare = await countFrame(page, game, tick);
  tableOf({ marked, bare });

  // A mark for each of the three, of two triangles, in one call more. The counter takes the pass
  // over the finished picture for a part of the scene, so the whole frame is asked.
  expect(marked.all.draws - bare.all.draws).toBe(1);
  expect(marked.all.triangles - bare.all.triangles).toBe(6);
  expect([marked.shadows, marked.depth]).toEqual([bare.shadows, bare.depth]);
});

for (const [name, query, tick] of [
  ['dungeon-rim', `shot=dungeon-rim&${FARTHEST}&${QUICK}`, tickOf('dungeon-rim')],
  ['dungeon-chapel', `shot=dungeon-chapel&${FARTHEST}&${QUICK}`, tickOf('dungeon-chapel')],
  ['catacomb', `room=catacomb&paused=1&seed=1&${FARTHEST}&${QUICK}`, 120],
  // Seven things alight by three lights, each with its shadow.
  ['fire', `shot=fire-three&${FARTHEST}&${QUICK}`, tickOf('fire-three')],
] as const) {
  test(`draws a frame of ${name} with no more than 2,000 calls`, async ({ page }) => {
    await countDraws(page);
    const game = await openGame(page, query);

    const frame = await countFrame(page, game, tick);

    tableOf({ [name]: frame });
    // A counter that saw nothing would pass every ceiling.
    for (const passes of [frame.shadows, frame.depth, frame.scene]) {
      expect(passes.draws).toBeGreaterThan(0);
    }
    expect(frame.all.draws).toBeLessThanOrEqual(CEILING);
  });
}

// In the room of fire: a dungeon gives him no flask where he begins, and has them far apart.
test('draws a frame of a pile and two pools burning with no more than 2,000 calls', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await countDraws(page);
  const game = await openGame(page, `shot=oil-pile&${FARTHEST}&${QUICK}`);

  const frame = await countFrame(page, game, tickOf('oil-pile'));

  tableOf({ 'pile and two pools': frame });
  const pools = await game.evaluate((hook) => hook.pools());
  expect(pools?.map(({ pool }) => pool)).toEqual(['burning', 'burning']);
  const things = (await game.evaluate((hook) => hook.burnables())) ?? [];
  // Of the pile, which is listed without the pools.
  expect(things.filter(({ stage }) => stage === 'burning').length).toBeGreaterThan(0);
  expect(frame.scene.draws).toBeGreaterThan(0);
  expect(frame.all.draws).toBeLessThanOrEqual(CEILING);
});

/**
 * From beside the pile of `dungeon-pile`, by so many ticks after the shot's own: he sets the barrel
 * alight, goes to the door behind him and holds his torch to it with the guard key held.
 */
const PILE_AND_DOOR: readonly (readonly [at: number, command: Command])[] = [
  [0, { kind: 'aim', character: 0, x: 19.5, z: 14.15 }],
  [20, { kind: 'interact', character: 0 }],
  [120, { kind: 'move', character: 0, x: -1.7, z: -1.85, pace: 'walk' }],
  [166, { kind: 'move', character: 0, x: 0, z: 0, pace: 'walk' }],
  [167, { kind: 'aim', character: 0, x: 18.1, z: 12 }],
  [167, { kind: 'guard', character: 0, up: true }],
  [200, { kind: 'interact', character: 0 }],
];

test('draws a frame of a dungeon in which a door and a pile burn with no more than 2,000 calls', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await countDraws(page);
  const game = await openGame(page, `shot=dungeon-pile&${FARTHEST}&${QUICK}`);
  const from = tickOf('dungeon-pile');
  await game.evaluate(
    async (hook, [script, start]) => {
      for (const [at, command] of script) {
        await hook.run(start + at);
        await hook.play([command]);
      }
    },
    [PILE_AND_DOOR, from] as const,
  );

  const frame = await countFrame(page, game, from + 330);

  tableOf({ 'door and pile': frame });
  const doors = (await game.evaluate((hook) => hook.doors())) ?? [];
  expect(doors.filter(({ fire }) => fire?.stage === 'burning')).toHaveLength(1);
  const things = (await game.evaluate((hook) => hook.burnables())) ?? [];
  expect(things.filter(({ stage }) => stage === 'burning').length).toBeGreaterThan(0);
  expect(frame.scene.draws).toBeGreaterThan(0);
  expect(frame.all.draws).toBeLessThanOrEqual(CEILING);
});

/** About the Warrior and the goblin of `bearer-torch`, three places for the spare fires of the trial. */
const ABOUT_THE_BEARER = [
  { x: 6, y: 1.25, z: 1.5 },
  { x: 3.5, y: 1.25, z: -1 },
  { x: 7, y: 1.25, z: -3.5 },
] as const;

test('draws a goblin with a torch and three fires with no more than 2,000 calls', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await countDraws(page);
  const tick = tickOf('bearer-torch');
  const game = await openGame(page, `shot=bearer-torch&fires=3&${FARTHEST}&${QUICK}`);
  const dark = await countFrame(page, game, tick);
  for (const [spare, at] of ABOUT_THE_BEARER.entries()) {
    await game.evaluate((hook, [one, where]) => hook.fire(one, where), [spare, at] as const);
  }
  const lit = await countFrame(page, game, tick + 1);
  tableOf({ dark, lit });

  // He is in the picture, and holds his torch: nothing has been let go.
  expect(await game.evaluate((hook) => hook.shown()?.[1]?.share)).toBe(1);
  expect(await game.evaluate((hook) => hook.events().map(({ kind }) => kind))).not.toContain(
    'dropped',
  );
  expect(lit.shadows.draws).toBeGreaterThan(dark.shadows.draws);
  expect(lit.all.draws).toBeLessThanOrEqual(CEILING);
});

/**
 * About the Warrior of `dungeon-rim`, over the gallery floor on which he stands, three places for the
 * spare fires of the trial (`fires=`, docs/milestones/m8.md) that he sees.
 */
const ABOUT_HIM = [
  { x: 24.38, y: 4.25, z: 6.35 },
  { x: 19.49, y: 4.25, z: 5.51 },
  { x: 26.48, y: 4.25, z: 5.78 },
] as const;

test('draws three spare fires with no more than 2,000 calls, and none lit as without them', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await countDraws(page);
  const tick = tickOf('dungeon-rim');
  const query = `shot=dungeon-rim&${FARTHEST}&${QUICK}`;
  const plain = await countFrame(page, await openGame(page, query), tick);
  const game = await openGame(page, `${query}&fires=3`);
  const dark = await countFrame(page, game, tick);
  for (const [spare, at] of ABOUT_HIM.entries()) {
    await game.evaluate((hook, [one, where]) => hook.fire(one, where), [spare, at] as const);
  }
  const lit = await countFrame(page, game, tick + 1);
  tableOf({ plain, dark, lit });

  // Waiting, they cost nothing.
  expect(dark).toEqual(plain);
  expect(lit.shadows.draws).toBeGreaterThan(plain.shadows.draws);
  expect(lit.all.draws).toBeLessThanOrEqual(CEILING);
});
