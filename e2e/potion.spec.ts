// What is found as the player meets it: it lies on the floor, the key of the free hand takes it and
// its slot counts it. In full health a potion is not drunk, and an elixir is. A weapon he changes to,
// and its skills take the slots of his own. The words of the line of the hand are held by
// apps/game/test/hud.test.ts: a paused game has none.
import { expect, type JSHandle } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import { openGame } from './game';
import { test } from './test';

// Hard and small shadows: none of this turns on them, and software is slow.
const QUERY = 'room=practice&width=640&height=360&atlas=2048&off=soft&paused=1&seed=1&hud=1';
const WARRIOR = 0;
/** One of the two flasks of the room, one phial and the axe, as content/rooms/practice.json lays them. */
const FLASK = { x: 3, z: 2.25 };
const PHIAL = { x: 3.8, z: 0 };
const AXE = { x: 1.2, z: -2.5 };
/** So near to it he stops: his hand reaches further. */
const BY = 1;

/** Walks him straight from where he is to what lies there, and stands. */
const comeTo = (game: JSHandle<DebugHook>, what: { x: number; z: number }): Promise<void> =>
  game.evaluate(
    async (hook, [to, by, warrior]) => {
      const gap = () => {
        const at = hook.state().characters[warrior]?.position;
        return at ? { x: to.x - at.x, z: to.z - at.z } : { x: 0, z: 0 };
      };
      const { x, z } = gap();
      const far = Math.hypot(x, z);
      await hook.play([{ kind: 'move', character: warrior, x: x / far, z: z / far, pace: 'walk' }]);
      for (let ticks = 0; ticks < 600 && Math.hypot(gap().x, gap().z) > by; ticks += 1) {
        await hook.run(hook.tick + 1);
      }
      await hook.play([
        { kind: 'move', character: warrior, x: 0, z: 0, pace: 'walk' },
        { kind: 'aim', character: warrior, x: to.x, z: to.z },
      ]);
      await hook.run(hook.tick + 30);
      await hook.frame(hook.tick);
    },
    [what, BY, WARRIOR] as const,
  );

const on = (game: JSHandle<DebugHook>, ticks: number): Promise<void> =>
  game.evaluate((hook, more) => hook.frame(hook.tick + more), ticks);

test('takes a flask from the floor, counts it and keeps it while he is unhurt', async ({
  page,
}) => {
  test.setTimeout(600_000);
  const game = await openGame(page, QUERY);
  const slot = page.locator('#vitals [data-skill="healing-potion"]');
  await on(game, 1);
  // The last is the potion that the dummy holds, which lies nowhere while it lives.
  expect(await game.evaluate((hook) => hook.finds())).toEqual([
    true,
    true,
    true,
    true,
    true,
    true,
    false,
  ]);
  await expect(slot.locator('em')).toHaveText('0');

  await comeTo(game, FLASK);
  await page.keyboard.press('KeyF');
  await on(game, 40);

  // The one that he did not go to lies where it was.
  expect(await game.evaluate((hook) => hook.finds())).toEqual([
    false,
    true,
    true,
    true,
    true,
    true,
    false,
  ]);
  await expect(slot.locator('em')).toHaveText('1');
  expect(await game.evaluate((hook) => hook.sounds())).toContain('find');

  await expect(slot).toContainText('not hurt');
  await page.keyboard.press('Digit3');
  await on(game, 2);

  await expect(slot.locator('em')).toHaveText('1');
  const events = await game.evaluate((hook) => hook.events());
  expect(events.filter(({ kind }) => kind === 'refused')).toHaveLength(1);
  expect(events.filter(({ kind }) => kind === 'drank')).toEqual([]);
});

test('takes a phial from the floor, drinks it and shows what it gives', async ({ page }) => {
  test.setTimeout(600_000);
  const game = await openGame(page, QUERY);
  const slot = page.locator('#vitals [data-skill="elixir"]');
  const chip = page.locator('.effects li[data-effect="owls-eyes"]');
  await on(game, 1);
  await expect(slot.locator('em')).toHaveText('0');

  await comeTo(game, PHIAL);
  await page.keyboard.press('KeyF');
  await on(game, 40);

  expect(await game.evaluate((hook) => hook.finds())).toEqual([
    true,
    true,
    true,
    false,
    true,
    true,
    false,
  ]);
  await expect(slot.locator('b')).toHaveText("Elixir of owl's eyes");
  await expect(slot.locator('em')).toHaveText('1');
  await expect(chip).toHaveCount(0);

  await page.keyboard.press('Digit4');
  await on(game, 70);

  await expect(slot.locator('b')).toHaveText('Elixir');
  await expect(slot.locator('em')).toHaveText('0');
  await expect(chip).toContainText("Owl's eyes");
  const events = await game.evaluate((hook) => hook.events());
  expect(events.filter(({ kind }) => kind === 'drank')).toHaveLength(1);
});

test('takes the axe from the floor, changes to it and back', async ({ page }) => {
  test.setTimeout(600_000);
  const game = await openGame(page, QUERY);
  const slot = page.locator('#vitals [data-skill="weapon"]');
  const first = page.locator('#vitals .skill').first();
  await on(game, 1);
  await expect(slot.locator('b')).toHaveText('Weapon');
  await expect(slot.locator('em')).toHaveText('0');
  await expect(first).toHaveAttribute('data-skill', 'cleave');

  await comeTo(game, AXE);
  await page.keyboard.press('KeyF');
  await on(game, 40);

  await expect(slot.locator('b')).toHaveText('Axe');
  await expect(slot.locator('em')).toHaveText('1');
  expect(await game.evaluate((hook) => hook.sounds())).toContain('find');

  await page.keyboard.press('KeyX');
  await on(game, 60);

  await expect(slot).toHaveAttribute('data-in-use');
  await expect(first).toHaveAttribute('data-skill', 'chop');
  await expect(first.locator('b')).toHaveText('Chop');

  await page.keyboard.press('KeyX');
  await on(game, 60);

  await expect(slot).not.toHaveAttribute('data-in-use');
  await expect(first).toHaveAttribute('data-skill', 'cleave');
  await expect(first.locator('b')).toHaveText('Cleave');
});
