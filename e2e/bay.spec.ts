import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import { expect, type Page } from '@playwright/test';

import { boxesOf } from '../apps/game/src/world/pieces';
import type { Piece, Room } from '../contracts/src/index';
import type { Box, Point } from '../packages/sim/src/index';
import { brightness, openGame, spotsOf } from './game';
import { test } from './test';

// The trial of the style: one half of the room is built from our own pieces, the other from KayKit's
// props (docs/adr/0006-the-look.md).

const QUERY = 'room=bay&width=640&height=360&paused=1&seed=1&atlas=2048';

// Read as files: a browser test cannot import a module that imports content.
const read = async (file: string): Promise<unknown> =>
  JSON.parse(await readFile(resolve(import.meta.dirname, '../content', file), 'utf8'));

async function solidBoxes(): Promise<readonly Box[]> {
  const room = (await read('rooms/bay.json')) as Room;
  const ids = [...new Set(room.pieces.map(({ piece }) => piece))];
  const pieces = await Promise.all(
    ids.map(async (id) => [id, (await read(`pieces/${id}.json`)) as Piece] as const),
  );
  return boxesOf(room, Object.fromEntries(pieces));
}

/** Those of the boxes that none of the others is, to the millimetre: the engine rounds. */
function missingFrom(others: readonly Box[], boxes: readonly Box[]): Box[] {
  const near = (a: Point, b: Point): boolean =>
    (['x', 'y', 'z'] as const).every((axis) => Math.abs(a[axis] - b[axis]) < 0.001);
  return boxes.filter(
    (box) => !others.some((other) => near(box.centre, other.centre) && near(box.size, other.size)),
  );
}

test('draws the bay as before, in both styles', async ({ page }) => {
  const game = await openGame(page, QUERY);
  await game.evaluate((hook) => hook.frame(120));

  // After an intended change to the look, run `make e2e-update SPEC=bay` and give the reason in the
  // pull request. The limits are those of the torch room (docs/adr/0003).
  await expect(page.locator('canvas')).toHaveScreenshot('bay.png', {
    threshold: 0.02,
    maxDiffPixels: 10,
  });
});

test('takes the shadows from the boxes of the room, all of them and nothing else', async ({
  page,
}) => {
  const game = await openGame(page, QUERY);

  const casting = (await game.evaluate((hook) => hook.casting())) ?? [];
  const solid = await solidBoxes();

  expect(missingFrom(casting, solid)).toEqual([]);
  expect(missingFrom(solid, casting)).toEqual([]);
  expect(casting).toHaveLength(solid.length);
});

interface Look {
  readonly level: number;
  readonly bright: number;
}

/** The light level at each point, and how bright the picture is there, from 0 to 255. */
async function lookAt(page: Page, points: readonly Point[]): Promise<Look[]> {
  const game = await openGame(page, QUERY);
  await game.evaluate((hook) => hook.frame(53));
  // A little above the floor: on it, a point would count as inside it.
  const levels = await game.evaluate(
    (hook, all) => all.map(({ x, y, z }) => hook.lightLevelAt(x, y + 0.01, z)),
    points,
  );
  const picture = await page.locator('canvas').screenshot();
  const bright = await brightness(page, picture, await spotsOf(game, points));
  return points.map((_, i) => ({ level: levels[i] ?? NaN, bright: bright[i] ?? NaN }));
}

const NONE: Look = { level: NaN, bright: NaN };

test('is dark where a pier hides the torch, and lit beside it', async ({ page }) => {
  // KayKit's floor behind its pillar, the same floor beside it, and the walls by both flames.
  const [dark = NONE, floor = NONE, kaykitWall = NONE, wall = NONE] = await lookAt(page, [
    { x: -6.6, y: 0, z: 2.6 },
    { x: -3, y: 0, z: 1.6 },
    { x: -2.2, y: 2.4, z: -1.7 },
    { x: 7.3, y: 2.4, z: -1.5 },
  ]);

  expect(dark.level).toBe(0);
  expect(dark.bright).toBeLessThan(8);
  expect(floor.level).toBeGreaterThan(0.5);
  for (const lit of [floor, kaykitWall, wall]) expect(lit.bright).toBeGreaterThan(40);
});

// Light decides who sees whom. So nobody may stand in what looks black and yet be lit
// (docs/design/look.md, "Dark and light").
test('shows on the floor how much light is there, down to a level of 0.15', async ({ page }) => {
  // All on our own floor: in the shadow of the sarcophagus, in that of the pier, where only the
  // torch of the other half shines, and clear of both.
  const [none = NONE, little = NONE, half = NONE] = await lookAt(page, [
    { x: 8.7, y: 0, z: 3.2 },
    { x: 2.7, y: 0, z: 3.2 },
    { x: 4.8, y: 0, z: 4.1 },
  ]);
  console.table({ none, little, half });

  expect(none.level).toBe(0);
  expect(little.level).toBeCloseTo(0.15, 1);
  expect(half.level).toBeCloseTo(0.5, 1);
  expect(none.bright).toBeLessThan(6);
  expect(little.bright).toBeGreaterThan(none.bright + 6);
  expect(half.bright).toBeGreaterThan(little.bright + 12);
});

test('says that it is loading until every file is there', async ({ page }) => {
  let release = (): void => undefined;
  const held = new Promise<void>((done) => {
    release = done;
  });
  await page.route(/niche-.*\.glb/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`/?${QUERY}`);
  await page.waitForRequest(/niche-.*\.glb/);

  await expect(page.getByRole('status')).toHaveText('Loading');
  expect(await page.evaluate(() => window.__mastema === undefined)).toBe(true);

  release();
  await page.waitForFunction(() => window.__mastema !== undefined);
  await expect(page.locator('#loading')).toBeHidden();
});

test.describe('without one of its models', () => {
  test.use({
    expectedErrors: /^Failed to load resource|^Mastema could not load pieces\/niche\.glb$/,
  });

  test('says which file could not be loaded', async ({ page }) => {
    await page.route(/niche-.*\.glb/, (route) => route.abort());
    await page.goto(`/?${QUERY}`);

    // The engine tries five times more, for about 6 s.
    await expect(page.getByRole('alert')).toHaveText('Mastema could not load pieces/niche.glb', {
      timeout: 20_000,
    });
    await expect(page.locator('#loading')).toBeHidden();
  });
});

test('fetches models and their decoder only for a room that has pieces', async ({ page }) => {
  const fetched: string[] = [];
  page.on('request', (request) => fetched.push(new URL(request.url()).pathname));
  const ofModels = (): string[] => fetched.filter((path) => /\.glb$|\.webp$|decoder/.test(path));

  // Nobody stands in this room, for a character may have a model too.
  await openGame(page, 'room=light-kinds&width=640&height=360&paused=1&seed=1');
  expect(ofModels()).toEqual([]);

  await openGame(page, QUERY);
  expect(ofModels()).toContainEqual(expect.stringContaining('decoder'));
  expect(ofModels()).toContainEqual(expect.stringContaining('.glb'));
});
