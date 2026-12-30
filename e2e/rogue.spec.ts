// The Rogue as the player has him: his figure with two daggers, his skills in the row, and what his
// blows look and sound like.
import { expect, type JSHandle } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import type { Command } from '../packages/sim/src/index';
import { openGame } from './game';
import { test } from './test';

// Hard and small shadows: none of this turns on them, and software is slow.
const QUERY =
  'class=rogue&room=practice&width=640&height=360&atlas=2048&off=soft&paused=1&seed=1&hud=1';
const ROGUE = 0;

const use = (skill: string): Command => ({ kind: 'use', character: ROGUE, skill });

/** Gives each command on its tick, in order, and draws the tick `until`. */
const play = (
  game: JSHandle<DebugHook>,
  script: readonly (readonly [number, Command])[],
  until: number,
): Promise<void> =>
  game.evaluate(
    async (hook, plan) => {
      for (const [at, command] of plan.script) {
        await hook.run(at);
        await hook.play([command]);
      }
      await hook.frame(plan.until);
    },
    { script, until },
  );

/** To within reach of the goblin, and facing it. */
const UP_TO_IT: readonly (readonly [number, Command])[] = [
  [0, { kind: 'move', character: ROGUE, x: -1, z: 0, pace: 'walk' }],
  [14, { kind: 'move', character: ROGUE, x: 0, z: 0, pace: 'walk' }],
  [14, { kind: 'aim', character: ROGUE, x: -1, z: 0 }],
];

test('draws the Rogue with his own model and names his skills', async ({ page }) => {
  test.setTimeout(300_000);
  const models: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.endsWith('.glb')) models.push(pathname);
  });
  const game = await openGame(page, QUERY);
  await play(game, [], 30);

  expect(models.filter((path) => /\/rogue-(?!hooded)[^/]*$/.test(path))).toHaveLength(1);
  expect(models.filter((path) => path.includes('rogue-hooded'))).toEqual([]);
  expect(await game.evaluate((hook) => hook.shown()?.[0]?.share)).toBe(1);
  const skills = await page
    .locator('#vitals [data-skill]')
    .evaluateAll((slots) => slots.map((slot) => slot.getAttribute('data-skill')));
  expect(skills).toEqual([
    'stab',
    'backstab',
    'poisoned-blade',
    'throw-sand',
    'snuff',
    'bandage',
    'guard',
    'dodge',
    'healing-potion',
    'elixir',
  ]);

  const sign = page.locator('#vitals .sneaking');
  await expect(sign).toBeHidden();
  await play(game, [[31, { kind: 'move', character: ROGUE, x: 0, z: 0, pace: 'sneak' }]], 33);
  await expect(sign).toBeVisible();
});

test('lets the goblin show the sand and the venom, and sounds each blow as it is', async ({
  page,
}) => {
  test.setTimeout(600_000);
  const game = await openGame(page, QUERY);
  const bar = page.locator('.foe[data-harm]');

  await play(game, [...UP_TO_IT, [30, use('stab')]], 70);
  expect(await game.evaluate((hook) => hook.sounds())).toEqual(
    expect.arrayContaining(['windup', 'swing', 'hit']),
  );

  await play(game, [[80, use('throw-sand')]], 110);
  expect(await game.evaluate((hook) => hook.sounds())).toEqual(
    expect.arrayContaining(['sand', 'grit']),
  );
  await expect(bar).toHaveAttribute('data-harm', 'blinded');

  await play(game, [[120, use('poisoned-blade')]], 180);
  expect(await game.evaluate((hook) => hook.sounds())).toContain('venom');
  // The sand still lies on it, and counts over the venom.
  await expect(bar).toHaveAttribute('data-harm', 'blinded');
  await play(game, [], 330);
  await expect(bar).toHaveAttribute('data-harm', 'venom');

  await play(game, [[340, use('backstab')]], 400);
  const sounds = await game.evaluate((hook) => hook.sounds());
  expect(sounds).toEqual(expect.arrayContaining(['hushedReady', 'hushedSwing']));
  const landed = await game.evaluate((hook) =>
    hook.events().flatMap((event) => (event.kind === 'hit' ? [event.skill] : [])),
  );
  expect(landed).toEqual(expect.arrayContaining(['stab', 'poisoned-blade', 'backstab']));
});
