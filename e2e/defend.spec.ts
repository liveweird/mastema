// Defence in the practice room, scripted tick by tick against the dummy's first stab.
import { expect, type JSHandle, type Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import { brightness, openGame, type Spot } from './game';
import { test } from './test';

const WARRIOR = 0;
const DUMMY = 1;

const PRACTICE = 'room=practice&width=640&height=360&paused=1&seed=1';

/** Where the camera shows a blow being parried, at the height of the shield. */
const WHERE_THEY_MEET: Spot = { x: 0.4804, y: 0.42 };

const run = (game: JSHandle<DebugHook>, tick: number): Promise<void> =>
  game.evaluate((hook, to) => hook.run(to), tick);

const frame = (game: JSHandle<DebugHook>, tick: number): Promise<void> =>
  game.evaluate((hook, to) => hook.frame(to), tick);

const guard = (game: JSHandle<DebugHook>): Promise<void> =>
  game.evaluate((hook) => hook.play([{ kind: 'guard', character: 0, up: true }]));

const dodge = (game: JSHandle<DebugHook>): Promise<void> =>
  game.evaluate((hook) => hook.play([{ kind: 'dodge', character: 0 }]));

const character = (game: JSHandle<DebugHook>, id: number) =>
  game.evaluate((hook, id) => {
    const found = hook.state().characters[id];
    if (!found) throw new Error(`There is no character ${String(id)}`);
    return found;
  }, id);

/** What became of the dummy's blows and of the Warrior's defence. */
const outcome = (game: JSHandle<DebugHook>) =>
  game.evaluate((hook) => {
    const told = ['hit', 'blocked', 'parried', 'guardBroken', 'dodged', 'staggered'];
    return hook.events().filter(({ kind }) => told.includes(kind));
  });

/** Runs on until the dummy winds up, and gives the first tick on which its blow can land. */
const watchForTheBlow = (game: JSHandle<DebugHook>): Promise<number> =>
  game.evaluate(async (hook, id) => {
    while (hook.tick < 600) {
      await hook.run(hook.tick + 1);
      const combat = hook.state().characters[id]?.combat;
      if (combat?.action === 'attack') return combat.activeAt;
    }
    throw new Error('The dummy never attacks');
  }, DUMMY);

const slot = (page: Page, id: string) => page.locator(`[data-skill="${id}"]`);

test('a guard raised 6 ticks before the blow parries it, and staggers the dummy for 72', async ({
  page,
}) => {
  const game = await openGame(page, PRACTICE);
  const blow = await watchForTheBlow(game);
  await run(game, blow - 7);
  await guard(game);

  await run(game, blow);

  expect(await outcome(game)).toEqual([
    expect.objectContaining({ kind: 'parried', tick: blow, character: WARRIOR }),
    expect.objectContaining({ kind: 'staggered', character: DUMMY, ticks: 72 }),
  ]);
  const { health, energy } = (await character(game, WARRIOR)).combat;
  expect([health, energy]).toEqual([100, 100]);
});

test('a guard raised early blocks the blow, which costs 18 energy and a little for the holding', async ({
  page,
}) => {
  const game = await openGame(page, PRACTICE);
  const blow = await watchForTheBlow(game);
  await run(game, blow - 21);
  await guard(game);

  await run(game, blow);

  expect(await outcome(game)).toEqual([
    expect.objectContaining({ kind: 'blocked', tick: blow, energy: 18 }),
  ]);
  const { health, energy } = (await character(game, WARRIOR)).combat;
  // It is up for 20 ticks before the blow, and from the 13th on each of them costs a twelfth.
  expect(health).toBe(100);
  expect(energy).toBeGreaterThan(80.5);
  expect(energy).toBeLessThan(82);
});

test('a dodge on the tick of the blow escapes it', async ({ page }) => {
  const game = await openGame(page, PRACTICE);
  const blow = await watchForTheBlow(game);
  await run(game, blow - 1);
  await dodge(game);

  await run(game, blow + 27);

  expect(await outcome(game)).toEqual([
    expect.objectContaining({ kind: 'dodged', tick: blow, character: WARRIOR }),
  ]);
  expect((await character(game, WARRIOR)).combat.health).toBe(100);
});

test('parries with the right button and dodges with Space, and the row says so', async ({
  page,
}) => {
  const game = await openGame(page, `${PRACTICE}&hud=1`);
  const blow = await watchForTheBlow(game);
  await expect(slot(page, 'guard').locator('kbd')).toHaveText('RMB');
  await run(game, blow - 7);
  await page.mouse.down({ button: 'right' });
  await frame(game, blow);
  await expect(slot(page, 'guard')).toHaveAttribute('data-in-use', '');
  await page.mouse.up({ button: 'right' });

  expect((await outcome(game))[0]).toMatchObject({ kind: 'parried', tick: blow });

  // Once the guard may come down, four dodges spend all the energy.
  await run(game, blow + 20);
  await expect(slot(page, 'dodge').locator('kbd')).toHaveText('Space');
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Space');
    await frame(game, blow + 20 + 30 * (i + 1));
  }

  const dodges = (await outcome(game)).filter(({ kind }) => kind === 'dodged');
  expect(dodges).toHaveLength(4);
  await expect(slot(page, 'dodge')).toHaveAttribute('data-unusable', '');
  await expect(slot(page, 'dodge').locator('small')).toHaveText('no energy');
  // The ring has lost its panes with it.
  await expect(page.locator('#vitals > .energy')).toHaveAttribute('style', /--share: 0(\.[12])?;/);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('draws a spark where the blow is parried, the same way from run to run', async ({ page }) => {
  const pictureOfTheParry = async () => {
    const game = await openGame(page, PRACTICE);
    const blow = await watchForTheBlow(game);
    await run(game, blow - 7);
    await guard(game);
    await frame(game, blow);
    return { game, blow, picture: await page.locator('canvas').screenshot() };
  };

  const first = await pictureOfTheParry();
  const again = await pictureOfTheParry();
  expect(again.picture.equals(first.picture)).toBe(true);

  // Measured while the spark still shows.
  await frame(again.game, again.blow + 9);
  const during = await page.locator('canvas').screenshot();
  await frame(again.game, again.blow + 30);
  const after = await page.locator('canvas').screenshot();
  const [struck = 0] = await brightness(page, during, [WHERE_THEY_MEET]);
  const [later = 0] = await brightness(page, after, [WHERE_THEY_MEET]);
  expect(struck).toBeGreaterThan(later + 60);
});
