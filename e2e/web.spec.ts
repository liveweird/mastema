import { expect, type JSHandle } from '@playwright/test';

import { SHOTS } from '../apps/game/src/debug/shots';
import type { DebugHook } from '../apps/game/src/debug-hook';
import { countDraws, countFrame } from './draws';
import { openGame } from './game';
import { open, openPanel } from './panel';
import { test } from './test';

// A web across a way in the picture (docs/design/look.md, "Webs"): `?room=web`, where the Warrior
// starts with the web in his hand and a lit torch, so that his hand burns it. Nothing here is
// compared with a kept picture.

// Without the soft shadows, which are slow on SwiftShader and say nothing of the web.
const QUERY = 'width=640&height=360&paused=1&seed=1&off=soft';
const WARRIOR = 0;
/** The box of the doorway that has the web, in content/rooms/web.json. */
const DOORWAY = { centre: { x: 0.1, y: 1.35, z: -3 }, size: { x: 0.3, y: 3.3, z: 2.1 } };
/** Long after his hand has burnt it and it has fallen to tatters. */
const TORN_BY = 60;

const frame = (game: JSHandle<DebugHook>, tick: number): Promise<void> =>
  game.evaluate((hook, to) => hook.frame(to), tick);

/** Whether the shadow of the web is among all that casts one. */
const webCasts = (game: JSHandle<DebugHook>): Promise<boolean> =>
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

test('a whole web casts and one that is gone does not', async ({ page }) => {
  const game = await openGame(page, `room=web&${QUERY}`);
  await frame(game, 1);
  const whole = await webCasts(game);

  await game.evaluate((hook, id) => hook.play([{ kind: 'interact', character: id }]), WARRIOR);
  await frame(game, TORN_BY);

  expect(whole).toBe(true);
  expect(await webCasts(game)).toBe(false);
  expect(await game.evaluate((hook) => hook.webs())).toEqual([{ whole: false, torn: 1 }]);
  expect(await game.evaluate((hook) => hook.sounds())).toContain('webBurn');
});

// Not paused: a paused game leaves the line of F empty, for text would end up in kept pictures.
test('F is offered at the web, his hand burns it and he walks through', async ({ page }) => {
  const game = await openGame(page, 'room=web&width=640&height=360&seed=1&off=soft&hud=1');
  const words = page.locator('#vitals .hand span');
  await expect(words).toHaveText('Burn the web');

  await page.keyboard.press('f');
  // The game runs, and a slow machine draws few frames a second, of five ticks at the most.
  await expect
    .poll(() => game.evaluate((hook) => hook.webs()), { timeout: 20_000 })
    .toEqual([{ whole: false, torn: 1 }]);
  await expect(words).not.toHaveText('Burn the web');

  // Up and left on the screen is along -x, through the doorway.
  await page.keyboard.down('w');
  await page.keyboard.down('a');
  await expect
    .poll(() => game.evaluate((hook) => hook.state().characters[0]?.position.x), {
      timeout: 20_000,
    })
    .toBeLessThan(-0.6);
  await page.keyboard.up('a');
  await page.keyboard.up('w');
});

test('a blow fells the web', async ({ page }) => {
  const game = await openGame(page, `room=web&${QUERY}`);

  await game.evaluate(
    (hook, id) => hook.play([{ kind: 'use', character: id, skill: 'cleave' }]),
    WARRIOR,
  );
  await frame(game, TORN_BY);

  expect(await game.evaluate((hook) => hook.events().map(({ kind }) => kind))).toContain('cut');
  expect(await game.evaluate((hook) => hook.webs())).toEqual([{ whole: false, torn: 1 }]);
});

// The reliquary's web, in the shot that has it alight. What no test in Node can tell is that the
// room draws what the views say.
test('a web over a thing burns away, with flames that a switch takes', async ({ page }) => {
  test.setTimeout(120_000);
  await countDraws(page);
  const tick = SHOTS['web-burning']?.tick ?? 0;
  const game = await openPanel(page, 'shot=web-burning&width=640&height=360&off=soft', tick);
  const over = () => game.evaluate((hook) => hook.websOver() ?? []);
  const [reliquary, ...others] = await over();
  expect(reliquary?.whole).toBe(false);
  expect(reliquary?.torn).toBeGreaterThan(0);
  expect(reliquary?.torn).toBeLessThan(1);
  expect(others).toEqual([
    { whole: true, torn: 0 },
    { whole: true, torn: 0 },
  ]);

  const alight = await countFrame(page, game, tick);
  await open(page, 'Picture');
  await page.getByRole('checkbox', { name: 'blaze' }).click();
  const without = await countFrame(page, game, tick);
  // Six cards of two triangles, in the one call that draws all flames.
  expect(alight.all.triangles - without.all.triangles).toBe(12);
  expect(alight.all.draws).toBe(without.all.draws);

  await frame(game, tick + TORN_BY);
  expect((await over())[0]).toEqual({ whole: false, torn: 1 });
});
