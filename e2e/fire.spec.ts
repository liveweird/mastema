import { expect, type JSHandle } from '@playwright/test';

import { SHOTS } from '../apps/game/src/debug/shots';
import type { DebugHook } from '../apps/game/src/debug-hook';
import { countBuilds } from './builds';
import { brightness, coloursOf, openGame, spotsOf } from './game';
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

test('barrels stand whole, then in flames, and are burnt out', async ({ page }) => {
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

test('the Warrior walks across where the burnt barrel stood', async ({ page }) => {
  test.setTimeout(300_000);
  const game = await openGame(page, `shot=fire-remains&${QUERY}`);

  // From beside the heap at (-4, -2.5) to before it, and then straight along z over it. Jolt holds
  // the world of the built game, which no unit test runs in.
  const reached = await game.evaluate(
    async (hook, [player, from]) => {
      await hook.frame(from);
      let tick = from;
      const where = () => hook.state().characters[player]?.position ?? { x: 0, z: 0 };
      const walk = async (x: number, z: number, there: () => boolean) => {
        await hook.play([{ kind: 'move', character: player, x, z, pace: 'walk' }]);
        for (const last = tick + 300; tick < last && !there();) {
          tick += 5;
          await hook.run(tick);
        }
      };
      await walk(-1, 0, () => where().x <= -3.9);
      await walk(0, 1, () => where().z >= -1.8);
      return where();
    },
    [WARRIOR, tickOf('fire-remains')] as const,
  );

  expect(reached.x).toBeCloseTo(-3.95, 0);
  expect(reached.z).toBeGreaterThanOrEqual(-1.8);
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

/** Where the shots of the oil throw to, and places on its pool and on the bare floor beside it. */
const OIL = { x: 2.5, z: -0.5 };
const ON_THE_POOL = [
  { x: OIL.x - 0.4, y: 0, z: OIL.z },
  { x: OIL.x + 0.4, y: 0, z: OIL.z },
  { x: OIL.x, y: 0, z: OIL.z - 0.4 },
  { x: OIL.x, y: 0, z: OIL.z + 0.4 },
];
const BESIDE_IT = ON_THE_POOL.map(({ x, z }) => ({
  x: OIL.x + (x - OIL.x) * 3,
  y: 0,
  z: OIL.z + (z - OIL.z) * 3,
}));

/** Places a little over the pool, where its flames stand. */
const OVER_IT = [-0.3, 0, 0.3].flatMap((x) =>
  [-0.3, 0, 0.3].flatMap((z) => [0.15, 0.4].map((y) => ({ x: OIL.x + x, y, z: OIL.z + z }))),
);

const middleOf = (values: readonly number[]): number =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

test('a flask flies, and its pool is told from the floor dark, alight and burnt', async ({
  page,
}) => {
  test.setTimeout(600_000);
  const look = async (name: string) => {
    const game = await openGame(page, `shot=${name}&${QUERY}`);
    await game.evaluate((hook, tick) => hook.frame(tick), tickOf(name));
    const picture = await page.locator('canvas').screenshot();
    const at = async (places: typeof ON_THE_POOL) =>
      middleOf(
        await brightness(page, picture, await spotsOf(game, places), { side: 3, linear: false }),
      );
    const over = await coloursOf(page, picture, await spotsOf(game, OVER_IT), {
      side: 3,
      linear: false,
    });
    return {
      pools: await game.evaluate((hook) => hook.pools()),
      /** How many of the places over it are the colour of a flame: far more red than blue. */
      flames: over.filter(([red, , blue]) => red - blue > 100).length,
      on: await at(ON_THE_POOL),
      beside: await at(BESIDE_IT),
    };
  };
  const none = { flask: false, pool: 'none' };

  expect((await look('oil-flying')).pools).toEqual([{ flask: true, pool: 'none' }, none]);
  const dark = await look('oil-dark');
  expect(dark.pools).toEqual([{ flask: false, pool: 'dark' }, none]);
  expect(dark.on).toBeLessThan(0.75 * dark.beside);
  expect(dark.flames).toBe(0);
  const burning = await look('oil-burning');
  expect(burning.pools).toEqual([{ flask: false, pool: 'burning' }, none]);
  expect(burning.flames).toBeGreaterThanOrEqual(4);
  const burnt = await look('oil-burnt');
  expect(burnt.pools).toEqual([{ flask: false, pool: 'burnt' }, none]);
  expect(burnt.on).toBeLessThan(0.75 * burnt.beside);
  expect(burnt.flames).toBe(0);
});

// The real key in a run that takes the keys and the mouse, after the script of the shot has brought
// him to hold a flask: the circle shows while it is held, and letting go throws it. Nothing is built
// late for it.
test('holding 5 shows where the flask would come down, and letting go throws it', async ({
  page,
}) => {
  test.setTimeout(600_000);
  const shot = SHOTS['oil-aim'];
  if (!shot?.placing) throw new Error('There is no shot oil-aim that holds a key');
  const { x, z } = shot.placing;
  await countBuilds(page);
  const game = await openGame(page, `room=fire&seed=1&${QUERY}`);
  const readyAt = await game.evaluate((hook) => hook.ready);
  for (const { at, command } of shot.script) {
    await game.evaluate(
      async (hook, [tick, told]) => {
        await hook.run(tick);
        await hook.play([told]);
      },
      [at, command] as const,
    );
  }
  const canvas = await page.locator('canvas').boundingBox();
  if (!canvas) throw new Error('There is no canvas');
  // The camera looks ahead by the cursor, so the cursor ends on another place than the one it was put
  // on: put it on the floor beside him, let the camera settle, and read where he aims.
  const settled = shot.tick + 60;
  await game.evaluate((hook, until) => hook.run(until), shot.tick);
  const [spot] = await spotsOf(game, [{ x, y: 0, z: z - 1.5 }]);
  if (!spot) throw new Error('The place is not in the picture');
  await page.mouse.move(canvas.x + spot.x * canvas.width, canvas.y + spot.y * canvas.height);
  await game.evaluate((hook, until) => hook.run(until), settled);
  const aim = await game.evaluate(
    (hook) => hook.state().characters[0]?.intent.aim ?? { x: 0, z: 0 },
  );
  /** Places on the outline of a circle as wide as a pool burns. */
  const outline = Array.from({ length: 12 }, (_, i) => ({
    x: aim.x + 0.71 * Math.cos((i * Math.PI) / 6),
    y: 0.03,
    z: aim.z + 0.71 * Math.sin((i * Math.PI) / 6),
  }));
  const look = async (): Promise<number[]> => {
    await game.evaluate((hook, until) => hook.frame(until), settled);
    const picture = await page.locator('canvas').screenshot();
    return brightness(page, picture, await spotsOf(game, outline), { side: 2, linear: false });
  };

  const without = await look();
  await page.keyboard.down('Digit5');
  const held = await look();
  await page.keyboard.up('Digit5');

  expect(held.filter((value, i) => value > (without[i] ?? 255) + 20).length).toBeGreaterThan(8);
  await game.evaluate((hook, until) => hook.run(until), settled + 60);
  await game.evaluate((hook, until) => hook.frame(until), settled + 60);
  expect(await game.evaluate((hook) => hook.pools()?.[0]?.pool)).toBe('burning');
  const kinds = await game.evaluate((hook) => hook.events().map(({ kind }) => kind));
  expect(kinds).toEqual(expect.arrayContaining(['took', 'threw', 'spilt']));
  const late = await page.evaluate(
    (ready) => window.__builds?.filter(({ at }) => at > ready).map(({ what }) => what),
    readyAt,
  );
  expect(late).toEqual([]);
});

// Twice the same run, but that in the second no flask is thrown. What differs between the two
// pictures of a tick is the fire of the pool, and it must be as strong at each place as the light
// level says.
test('the floor by a burning pool looks as bright as the light level says', async ({ page }) => {
  test.setTimeout(600_000);
  const shot = SHOTS['oil-burning'];
  if (!shot) throw new Error('There is no shot oil-burning');
  const places: { x: number; y: number; z: number }[] = [];
  // Towards the camera from the pool, past where his torch lights the floor to the full.
  for (let x = 1.6; x <= 2.81; x += 0.3) {
    for (let z = 2.4; z <= 3.31; z += 0.3) places.push({ x, y: 0.01, z });
  }
  const look = async (script: typeof shot.script) => {
    const game = await openGame(
      page,
      'room=fire&width=640&height=360&paused=1&seed=1&calibration=1',
    );
    for (const { at, command } of script) {
      await game.evaluate(
        async (hook, [tick, told]) => {
          await hook.run(tick);
          await hook.play([told]);
        },
        [at, command] as const,
      );
    }
    await game.evaluate(async (hook, to) => {
      await hook.run(to);
      await hook.frame(to);
    }, shot.tick);
    const picture = await page.locator('canvas').screenshot();
    return {
      levels: await game.evaluate(
        (hook, all) => all.map(({ x, y, z }) => hook.lightLevelAt(x, y, z)),
        places,
      ),
      light: await brightness(page, picture, await spotsOf(game, places), {
        side: 3,
        linear: true,
      }),
    };
  };
  const lit = await look(shot.script);
  const dark = await look(shot.script.filter(({ command }) => command.kind !== 'use'));

  /** Where the flame of the pool is. */
  const flame = { x: OIL.x, y: 1.1, z: OIL.z };
  const ratios = places.flatMap(({ x, y, z }, i) => {
    const level = (lit.levels[i] ?? 0) - (dark.levels[i] ?? 0);
    const light = (lit.light[i] ?? 0) - (dark.light[i] ?? 0);
    // How squarely the light falls on the floor there, which the light level does not count.
    const squarely = (flame.y - y) / Math.hypot(flame.x - x, flame.y - y, flame.z - z);
    return level > 0.03 && (lit.levels[i] ?? 0) < 1 ? [light / level / squarely] : [];
  });
  const usual = middleOf(ratios);

  expect(ratios.length).toBeGreaterThan(12);
  expect(usual).toBeGreaterThan(0);
  for (const ratio of ratios) expect(Math.max(ratio / usual, usual / ratio)).toBeLessThan(1.5);
});
