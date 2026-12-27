// What a frame draws, counted from WebGPU itself (e2e/draws.ts): the savings that leave the picture
// as it is, and the ceiling of a frame (docs/adr/0007).
import { expect, type JSHandle } from '@playwright/test';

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
  const look = async () => ({
    frame: await countFrame(page, game, tick),
    picture: await canvasOf(page, game),
    casting: await castersOf(game),
  });

  await expect(merged).toBeChecked();
  const together = await look();
  await merged.click();
  const apart = await look();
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
