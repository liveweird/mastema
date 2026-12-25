// What a wound does to the picture and the HUD: the chips, the bandages and the bar of the bandage,
// the blur and the blind fan of a head wound, and the colour of a bleeding enemy's bar. The pictures
// are left in test-results/effects/ for a person to look at.
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';

import { expect, type JSHandle, type Page } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import type { Command } from '../packages/sim/src/index';
import { openGame } from './game';
import { test } from './test';

const WARRIOR = 0;
/** The brute, or in the practice room the dummy. */
const FOE = 1;
const BRUTE = 'fight=orc-brute&seed=1&width=640&height=360&paused=1&atlas=2048';
/** After the Slam, when the Warrior is on his feet again. */
const RECOVERED = 54;

const picturePath = (name: string): string =>
  resolve(import.meta.dirname, '../test-results/effects', `${name}.png`);

const play = (game: JSHandle<DebugHook>, commands: Command[]): Promise<void> =>
  game.evaluate((hook, given) => hook.play(given), commands);

const frame = (game: JSHandle<DebugHook>, tick: number): Promise<void> =>
  game.evaluate((hook, to) => hook.frame(to), tick);

const picture = (page: Page, name: string): Promise<Buffer> =>
  page.locator('canvas').screenshot({ path: picturePath(name) });

/**
 * From the first tick on, the Warrior runs at the brute, stops 6 m before it and waits for its Slam.
 * Returns the tick on which his head is wounded.
 */
function untilWounded(game: JSHandle<DebugHook>): Promise<number> {
  return game.evaluate(
    async (hook, { him, it }) => {
      const state = () => hook.state().characters;
      while (hook.tick < 900) {
        const [warrior, brute] = [state()[him], state()[it]];
        if (!warrior || !brute) throw new Error('Somebody is missing');
        const x = brute.position.x - warrior.position.x;
        const z = brute.position.z - warrior.position.z;
        if (hook.tick === 0) {
          await hook.play([
            { kind: 'aim', character: him, x: brute.position.x, z: brute.position.z },
            { kind: 'move', character: him, x, z, pace: 'run' },
          ]);
        } else if (Math.hypot(x, z) < 6) {
          await hook.play([{ kind: 'move', character: him, x: 0, z: 0, pace: 'walk' }]);
        }
        await hook.run(hook.tick + 1);
        if (state()[him]?.effects.some(({ effect }) => effect === 'head-wound')) return hook.tick;
      }
      throw new Error('His head is never wounded');
    },
    { him: WARRIOR, it: FOE },
  );
}

/** Sends the brute off, tick by tick, so that it breaks off nothing. */
function withoutTheBrute(game: JSHandle<DebugHook>, to: number): Promise<void> {
  return game.evaluate(
    async (hook, { it, to }) => {
      while (hook.tick < to) {
        await hook.play([
          { kind: 'move', character: it, x: -1, z: 0.3, pace: 'run' },
          { kind: 'aim', character: it, x: -600, z: 0 },
        ]);
        await hook.run(hook.tick + 1);
      }
      await hook.frame(to);
    },
    { it: FOE, to },
  );
}

test.beforeAll(async () => {
  await mkdir(resolve(import.meta.dirname, '../test-results/effects'), { recursive: true });
});

test('shows a head wound as a chip, counts the bandages and runs a bar for one', async ({
  page,
}) => {
  const game = await openGame(page, `${BRUTE}&hud=1`);
  const chip = page.locator('.effects li[data-effect="head-wound"]');
  const stock = page.locator('.skill[data-skill="bandage"] .stock');
  const channel = page.locator('.channel');
  await frame(game, 0);
  await expect(stock).toHaveText('3');
  await expect(chip).toHaveCount(0);
  await expect(channel).toBeHidden();

  const wounded = await untilWounded(game);
  await frame(game, wounded + RECOVERED);
  await expect(chip).toBeVisible();
  await expect(chip).toHaveText('Head wounduntil treated');
  await page.screenshot({ path: picturePath('hud-head-wound') });

  await play(game, [{ kind: 'use', character: WARRIOR, skill: 'bandage' }]);
  await withoutTheBrute(game, wounded + RECOVERED + 60);
  await expect(channel).toBeVisible();
  await expect(channel).toHaveText('Bandage');
  await expect(stock).toHaveText('3');
  await page.screenshot({ path: picturePath('hud-bandaging') });

  await withoutTheBrute(game, wounded + RECOVERED + 200);
  await expect(chip).toBeHidden();
  await expect(channel).toBeHidden();
  await expect(stock).toHaveText('2');
});

test('blurs the picture and shows the blind floor for a head wound, unless switched off', async ({
  page,
}) => {
  const drawn = async (name: string, off: string) => {
    const game = await openGame(page, `${BRUTE}${off}`);
    await frame(game, 0);
    const whole = await picture(page, `${name}-whole`);
    const wounded = await untilWounded(game);
    await frame(game, wounded + RECOVERED);
    return { whole, hurt: await picture(page, `${name}-wounded`) };
  };

  const all = await drawn('canvas', '');
  const neither = await drawn('canvas-off-blur-blind', '&off=blur,blind');
  const noBlur = await drawn('canvas-off-blur', '&off=blur');
  const noFan = await drawn('canvas-off-blind', '&off=blind');

  // Without a wound the switches have nothing to take away.
  expect(neither.whole.equals(all.whole)).toBe(true);
  expect(noBlur.whole.equals(all.whole)).toBe(true);
  expect(noFan.whole.equals(all.whole)).toBe(true);
  // With one, each takes something away.
  const hurt = [all, neither, noBlur, noFan].map((each) => each.hurt);
  for (const [at, first] of hurt.entries()) {
    for (const second of hurt.slice(at + 1)) expect(first.equals(second)).toBe(false);
  }
});

test('colours the bar of an enemy that bleeds', async ({ page }) => {
  const game = await openGame(page, 'room=practice&width=640&height=360&paused=1&seed=1&hud=1');
  const bar = page.locator('.foe');
  const walk = async (x: number, z: number, ticks: number): Promise<void> => {
    await play(game, [{ kind: 'move', character: WARRIOR, x, z, pace: 'walk' }]);
    await game.evaluate((hook, more) => hook.run(hook.tick + more), ticks);
  };
  // Round behind the dummy, which never turns: a blow there is critical, and cuts.
  await walk(0, -1, 30);
  await walk(-1, 0, 70);
  await walk(0, 1, 30);
  await walk(0, 0, 1);
  const dummy = await game.evaluate((hook, it) => hook.state().characters[it]?.position, FOE);
  if (!dummy) throw new Error('There is no dummy');
  await play(game, [
    { kind: 'aim', character: WARRIOR, x: dummy.x, z: dummy.z },
    { kind: 'use', character: WARRIOR, skill: 'cleave' },
  ]);
  await game.evaluate((hook) => hook.frame(hook.tick + 45));

  await expect(bar).toBeVisible();
  await expect(bar).toHaveAttribute('data-harm', 'bleeding');
  await page.screenshot({ path: picturePath('hud-bleeding-enemy') });
});
