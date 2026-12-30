import { expect, type JSHandle } from '@playwright/test';

import { SHOTS } from '../apps/game/src/debug/shots';
import type { DebugHook } from '../apps/game/src/debug-hook';
import { coloursOf, openGame, spotsOf } from './game';
import { test } from './test';

// Things that burn in the picture (docs/design/look.md, "Things that burn"): `?room=fire`, in the
// shot that sets three of its barrels alight and in those of the fire that spreads. That the light
// level and the picture agree is in
// light-kinds.spec.ts, and that nothing is built late in built.spec.ts.

// Without the soft shadows, which are slow on SwiftShader and say nothing of the fire.
const QUERY = 'width=640&height=360&paused=1&off=soft';

const tickOf = (name: string): number => SHOTS[name]?.tick ?? 0;

const things = (game: JSHandle<DebugHook>) => game.evaluate((hook) => hook.burnables() ?? []);
/** The room lists four barrels, then the row of crates from one end, the pile and two apart. */
const THINGS = 15;
const ROW = [4, 9] as const;
const PILE = [9, 13] as const;
const whole = { stage: 'whole', charred: 0, glow: 0, flames: 0 };
const stillWhole = (count: number) => Array.from({ length: count }, () => whole);

test('barrels stand whole, then in flames, and are left charred', async ({ page }) => {
  test.setTimeout(300_000);
  const game = await openGame(page, `shot=fire-burning&${QUERY}`);

  await game.evaluate((hook, tick) => hook.frame(tick), tickOf('fire-burning'));
  const burning = await things(game);

  expect(burning).toHaveLength(THINGS);
  expect(burning.slice(0, 3).map(({ stage }) => stage)).toEqual(['burning', 'burning', 'burning']);
  for (const { flames, charred } of burning.slice(0, 3)) {
    expect(flames).toBeGreaterThan(0);
    expect(charred).toBeGreaterThan(0);
  }
  expect(burning.slice(3)).toEqual(stillWhole(THINGS - 3));
  expect(await game.evaluate((hook) => hook.sounds())).toEqual(
    expect.arrayContaining(['catchFire', 'crackle']),
  );

  await game.evaluate((hook, tick) => hook.frame(tick), tickOf('fire-charred'));

  expect(await things(game)).toEqual([
    ...[0, 1, 2].map(() => ({ stage: 'burnt', charred: 1, glow: 0, flames: 0 })),
    ...stillWhole(THINGS - 3),
  ]);
});

test('the fire takes the row from one end, and the next crate smoulders', async ({ page }) => {
  test.setTimeout(300_000);
  const game = await openGame(page, `shot=fire-row&${QUERY}`);

  await game.evaluate((hook, tick) => hook.frame(tick), tickOf('fire-row'));
  const row = (await things(game)).slice(...ROW);

  expect(row.map(({ stage }) => stage)).toEqual([
    'burning',
    'burning',
    'burning',
    'whole',
    'whole',
  ]);
  expect(row[3]?.glow).toBeGreaterThan(0);
  expect(row[4]).toEqual(whole);

  // The room is pale and the wood is not, neither whole nor hot: a glow without its colour is pink.
  const top = (z: number) => ({ x: -6.2, y: 0.72, z });
  const floor = { x: -4.5, y: 0, z: 2.5 };
  const spots = await spotsOf(game, [top(2.5), top(3.75), floor]);
  const colours = await coloursOf(page, await page.locator('#view').screenshot(), spots);
  const [hot = 0, wood = 0, stone = 0] = colours.map(([red, green, blue]) => red / (green + blue));
  expect(hot).toBeGreaterThan(1.4 * stone);
  expect(wood).toBeGreaterThan(1.4 * stone);
});

test('a torch that is thrown into the pile sets it alight', async ({ page }) => {
  test.setTimeout(300_000);
  const game = await openGame(page, `shot=fire-pile&${QUERY}`);

  await game.evaluate((hook, tick) => hook.frame(tick), tickOf('fire-pile'));
  const all = await things(game);

  expect(all.slice(...PILE).map(({ stage }) => stage)).toEqual(Array(4).fill('burning'));
  expect(all.filter(({ stage }) => stage !== 'whole')).toHaveLength(4);
});
