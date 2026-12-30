// The Hunter as the player has him: his figure with bow, crossbow and knife, his arrows and bolts on
// their slots, a shot that he places before he looses it, and what each weapon sounds like.
import { expect, type JSHandle, type Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import type { Command } from '../packages/sim/src/index';
import { brightness, openGame, type Spot, spotsOf } from './game';
import { test } from './test';

// Hard and small shadows: none of this turns on them, and software is slow.
const QUERY =
  'class=hunter&room=practice&width=640&height=360&atlas=2048&off=soft&paused=1&seed=1&hud=1';
const HUNTER = 0;

const use = (skill: string): Command => ({ kind: 'use', character: HUNTER, skill });

const run = (game: JSHandle<DebugHook>, tick: number): Promise<void> =>
  game.evaluate((hook, to) => hook.run(to), tick);

const frame = (game: JSHandle<DebugHook>, tick: number): Promise<void> =>
  game.evaluate((hook, to) => hook.frame(to), tick);

/** Gives the command on the tick `at` and draws the tick `until`. */
const play = async (
  game: JSHandle<DebugHook>,
  at: number,
  command: Command,
  until: number,
): Promise<void> => {
  await run(game, at);
  await game.evaluate((hook, given) => hook.play([given]), command);
  await frame(game, until);
};

const stock = (page: Page, skill: string) => page.locator(`[data-skill="${skill}"] em`);

/** The skills that left the string or the crossbow, in order. */
const loosed = (game: JSHandle<DebugHook>): Promise<string[]> =>
  game.evaluate((hook) =>
    hook.events().flatMap((event) => (event.kind === 'loosed' ? [event.skill] : [])),
  );

test('draws the Hunter with his own models, and counts his arrows and bolts', async ({ page }) => {
  test.setTimeout(300_000);
  const models: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.endsWith('.glb')) models.push(pathname);
  });
  const game = await openGame(page, QUERY);
  await frame(game, 30);

  // His own, the file that lends him his crossbow and the dummy: each once.
  expect(models.filter((path) => /\/hunter[^/]*$/.test(path))).toHaveLength(1);
  expect(models.filter((path) => path.includes('knight'))).toEqual([]);
  expect(models.filter((path) => path.includes('rogue-hooded'))).toHaveLength(1);
  expect(models.filter((path) => path.includes('goblin-skirmisher'))).toHaveLength(1);
  expect(await game.evaluate((hook) => hook.shown()?.[0]?.share)).toBe(1);
  const skills = await page
    .locator('#vitals [data-skill]')
    .evaluateAll((slots) => slots.map((slot) => slot.getAttribute('data-skill')));
  expect(skills).toEqual([
    'quick-shot',
    'aimed-shot',
    'crippling-bolt',
    'kick',
    'knife',
    'bandage',
    'guard',
    'dodge',
    'healing-potion',
    'elixir',
  ]);
  await expect(stock(page, 'aimed-shot')).toHaveText('20');
  await expect(stock(page, 'crippling-bolt')).toHaveText('10');
});

test('places an Aimed Shot, looses it as the key is let go, and uses each weapon', async ({
  page,
}) => {
  test.setTimeout(600_000);
  const game = await openGame(page, QUERY);
  // The cursor beyond him to the side, over bare floor that the line will cross.
  const [aim, onTheLine, beside] = await spotsOf(game, [
    { x: 1, y: 0, z: 3.5 },
    { x: 1, y: 0, z: 2.5 },
    { x: 1.8, y: 0, z: 2.5 },
  ]);
  if (!aim || !onTheLine || !beside) throw new Error('A spot is missing');
  await page.mouse.move(aim.x * 640, aim.y * 360);
  /** How much brighter the floor is where the line lies than beside it. */
  const marked = async (): Promise<number> => {
    const spots: readonly Spot[] = [onTheLine, beside];
    const picture = await page.locator('canvas').screenshot();
    const [on = 0, off = 1] = await brightness(page, picture, spots, { side: 3, linear: false });
    return on / off;
  };
  await frame(game, 30);
  const bare = await marked();

  await page.keyboard.down('KeyQ');
  await frame(game, 40);

  expect(await marked()).toBeGreaterThan(bare * 1.04);
  // Nothing has begun, and nothing is paid.
  expect(
    await game.evaluate((hook) => hook.events().filter(({ kind }) => kind === 'skillStarted')),
  ).toEqual([]);
  await expect(stock(page, 'aimed-shot')).toHaveText('20');

  await page.keyboard.up('KeyQ');
  await frame(game, 110);

  expect(await loosed(game)).toEqual(['aimed-shot']);
  await expect(stock(page, 'aimed-shot')).toHaveText('19');
  await expect(stock(page, 'quick-shot')).toHaveText('19');

  // The dummy strikes back every two seconds and can lunge, and he reloads for almost as long: he
  // runs out of its reach first.
  const go = (x: number): Command => ({ kind: 'move', character: HUNTER, x, z: 0, pace: 'run' });
  await play(game, 140, go(1), 190);
  await play(game, 191, go(0), 195);
  await play(game, 200, use('crippling-bolt'), 350);
  await play(game, 360, use('knife'), 410);

  expect(await loosed(game)).toEqual(['aimed-shot', 'crippling-bolt']);
  await expect(stock(page, 'crippling-bolt')).toHaveText('9');
  expect(await game.evaluate((hook) => hook.sounds())).toEqual(
    expect.arrayContaining([
      'bowDraw',
      'bowLoose',
      'crossbowLoose',
      'crossbowReload',
      'crossbowNock',
      'knifeStroke',
    ]),
  );
});

test('lays a ring under the enemy that the placed shot would hit, and none as it points past', async ({
  page,
}) => {
  test.setTimeout(600_000);
  const game = await openGame(page, QUERY);
  await frame(game, 10);
  let tick = 10;
  /** The camera looks ahead by the cursor's place, so the cursor is put anew until it holds. */
  const point = async (x: number, y: number, z: number): Promise<void> => {
    for (let again = 0; again < 4; again += 1) {
      const [spot] = await spotsOf(game, [{ x, y, z }]);
      if (!spot) throw new Error('A spot is missing');
      await page.mouse.move(spot.x * 640, spot.y * 360);
      tick += 4;
      await frame(game, tick);
    }
  };
  /** How bright the floor is where the ring of the dummy lies, on the side of the camera. */
  const underIt = async (): Promise<number> => {
    const spots = await spotsOf(game, [
      { x: -1, y: 0, z: 0.38 },
      { x: -0.73, y: 0, z: 0.27 },
    ]);
    const picture = await page.locator('canvas').screenshot();
    const [one = 0, two = 0] = await brightness(page, picture, spots, { side: 3, linear: false });
    return one + two;
  };
  // The dummy stands 2 m before him.
  await point(-1, 0.6, 0);
  await page.keyboard.down('KeyQ');
  await point(-1, 0.6, 0);
  const ringed = await underIt();

  // Further from the dummy than a shot looks for its mark.
  await point(-4, 0, -3);
  const bare = await underIt();

  expect(ringed).toBeGreaterThan(bare * 1.15);
});
