// What a frame draws, counted from WebGPU itself (e2e/draws.ts): the savings that leave the picture
// as it is, and the ceiling of a frame (docs/adr/0007). A picture is compared within one load: two
// loads may differ in a few pixels.
import { expect, type JSHandle, type Page } from '@playwright/test';

import { SHOTS } from '../apps/game/src/debug/shots';
import type { DebugHook } from '../apps/game/src/debug-hook';
import { countDraws, countFrame, type Frame } from './draws';
import { openGame } from './game';
import { canvasOf, open, openPanel } from './panel';
import { test } from './test';

const SIZE = 'width=640&height=360';
/** A dungeon is slow to draw in software: small shadows, and hard ones. */
const QUICK = `${SIZE}&atlas=2048&off=soft`;

/** The most draw calls that a frame may take. Only the owner raises it. */
const CEILING = 2000;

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

// That the marks are drawn at all, which only a GPU can tell.
test('draws the threat marks of all enemies in one call, unless switched off', async ({ page }) => {
  test.setTimeout(180_000);
  await countDraws(page);
  const tick = tickOf('dungeon-rim');
  const game = await openPanel(page, `shot=dungeon-rim&${QUICK}`, tick);
  await open(page, 'Picture');
  const noticed = page.getByRole('checkbox', { name: 'noticed' });

  await expect(noticed).toBeChecked();
  const marked = await countFrame(page, game, tick);
  await noticed.click();
  const bare = await countFrame(page, game, tick);
  tableOf({ marked, bare });

  // Two hunt him there: a mark for each, of two triangles, in one call more. The counter takes the
  // pass over the finished picture for a part of the scene, so the whole frame is asked.
  expect(marked.all.draws - bare.all.draws).toBe(1);
  expect(marked.all.triangles - bare.all.triangles).toBe(4);
  expect([marked.shadows, marked.depth]).toEqual([bare.shadows, bare.depth]);
});

for (const [name, query, tick] of [
  ['dungeon-rim', `shot=dungeon-rim&${QUICK}`, tickOf('dungeon-rim')],
  ['dungeon-chapel', `shot=dungeon-chapel&${QUICK}`, tickOf('dungeon-chapel')],
  ['catacomb', `room=catacomb&paused=1&seed=1&${QUICK}`, 120],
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
