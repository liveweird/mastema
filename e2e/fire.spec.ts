import { expect, type JSHandle } from '@playwright/test';

import { SHOTS } from '../apps/game/src/debug/shots';
import type { DebugHook } from '../apps/game/src/debug-hook';
import { coloursOf, openGame, spotsOf } from './game';
import { test } from './test';

// Things and creatures that burn in the picture (docs/design/look.md, "Things that burn" and
// "Creatures that burn"): the shots of `?room=fire`. That the light level and the picture agree is in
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
  const picture = await page.locator('#view').screenshot();
  const colours = await coloursOf(page, picture, spots);
  const [hot = 0, wood = 0, stone = 0] = colours.map(([red, green, blue]) => red / (green + blue));
  expect(hot).toBeGreaterThan(1.4 * stone);
  expect(wood).toBeGreaterThan(1.4 * stone);

  // The smouldering crate chars from the side of the fire, which is towards -z of it, and its other
  // side is as whole wood. With no patch the two are within a tenth of one another.
  const sides = await spotsOf(game, [top(2.39), top(2.72)]);
  const reds = await coloursOf(page, picture, sides, { side: 6, linear: false });
  const [facing = 0, other = 0] = reds.map(([red]) => red);
  expect(facing).toBeGreaterThan(1.3 * other);
});

test('a torch that is thrown into the pile sets it alight', async ({ page }) => {
  test.setTimeout(300_000);
  const game = await openGame(page, `shot=fire-pile&${QUERY}`);

  await game.evaluate((hook, tick) => hook.frame(tick), tickOf('fire-pile'));
  const all = await things(game);

  expect(all.slice(...PILE).map(({ stage }) => stage)).toEqual(Array(4).fill('burning'));
  expect(all.filter(({ stage }) => stage !== 'whole')).toHaveLength(4);
});

/** By id, in the room of these shots: the player, the goblin of the lone barrel and that of the pile. */
const [WARRIOR, GOBLIN] = [0, 2];
/** The room has one light of its own, his torch, and then those that are lent. */
const LENT = [1, 2, 3];
const unburnt = { flames: 0, light: -1 };

test('a goblin that caught at the pile burns, by the light of the pile', async ({ page }) => {
  test.setTimeout(300_000);
  const game = await openGame(page, `shot=burning-goblin&${QUERY}`);

  await game.evaluate((hook, tick) => hook.frame(tick), tickOf('burning-goblin'));
  const fires = await game.evaluate((hook) => hook.bodyFires() ?? []);

  expect(fires[GOBLIN]?.flames).toBeGreaterThan(0);
  expect(fires[WARRIOR]).toEqual(unburnt);
});

test('the Warrior burns with a light of his own, says so, and rolls it out', async ({ page }) => {
  test.setTimeout(300_000);
  const game = await openGame(page, `shot=burning-warrior&${QUERY}`);
  const tick = tickOf('burning-warrior');

  await game.evaluate((hook, to) => hook.frame(to), tick);
  const [burning] = await game.evaluate((hook) => hook.bodyFires() ?? []);

  expect(burning?.flames).toBeGreaterThan(0);
  expect(LENT).toContain(burning?.light);
  await expect(page.locator('.effects li[data-effect="burning"]')).toBeVisible();
  expect(await game.evaluate((hook) => hook.sounds())).toContain('alight');

  await game.evaluate(
    async (hook, [player, to]) => {
      await hook.play([{ kind: 'dodge', character: player }]);
      await hook.run(to);
      await hook.frame(to);
    },
    [WARRIOR, tick + 5] as const,
  );

  expect(await game.evaluate((hook) => hook.bodyFires()?.[0])).toEqual(unburnt);
  await expect(page.locator('.effects li[data-effect="burning"]')).toBeHidden();
  expect(await game.evaluate((hook) => hook.sounds())).toContain('smother');
});

test('the Hunter lights an arrow at the torch, and it sets a crate alight across the hall', async ({
  page,
}) => {
  test.setTimeout(300_000);
  /** The crate that stands alone, in the room's list. */
  const CRATE = 13;
  const game = await openGame(page, `shot=fire-arrow-struck&${QUERY}`);

  await game.evaluate((hook, tick) => hook.frame(tick), tickOf('fire-arrow-struck'));

  const stages = (await things(game)).map(({ stage }) => stage);
  expect(stages).toEqual(stages.map((_, thing) => (thing === CRATE ? 'burning' : 'whole')));
  // The arrow is lost, and is drawn for as long as it burns.
  const arrows = await game.evaluate((hook) => hook.arrows() ?? []);
  expect(arrows.filter(({ drawn }) => drawn)).toMatchObject([{ state: 'broken' }]);
});
