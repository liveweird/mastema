import { expect } from '@playwright/test';

import { SHOTS } from '../apps/game/src/debug/shots';
import { openGame } from './game';
import { test } from './test';

// A generated dungeon in the game (docs/milestones/m4.md, slice 14): `?dungeon=1`.

test('opens a dungeon, with the Warrior drawn at its start', async ({ page }) => {
  const game = await openGame(page, 'dungeon=1&width=640&height=360&paused=1&atlas=2048&off=soft');

  await game.evaluate((hook) => hook.frame(1));

  const [him] = await game.evaluate((hook) => hook.state().characters);
  // The mark `start` of this dungeon, on its lowest storey.
  expect(him).toMatchObject({ character: 'warrior', position: { x: 35.75, y: 0, z: -9 } });
  expect(await game.evaluate((hook) => hook.shown()?.[0]?.share)).toBe(1);
  // Every door of it is shut, those into its halls and the way out too.
  const doors = await game.evaluate((hook) => hook.doors() ?? []);
  expect(doors.length).toBeGreaterThanOrEqual(11);
  expect(doors.every(({ shut }) => shut)).toBe(true);
});

test('has those of its kind in it, and R starts it over while they live', async ({ page }) => {
  const game = await openGame(page, 'dungeon=1&width=640&height=360&paused=1&atlas=2048&off=soft');
  // Those whom its kind puts there, 7 to 9 of them, after him.
  expect((await game.evaluate((hook) => hook.state().characters)).length).toBeGreaterThan(7);
  await game.evaluate((hook) => hook.run(30));

  await page.keyboard.press('KeyR');

  expect(await game.evaluate((hook) => hook.tick)).toBe(0);
});

// He stands before the grate of the last hall, as the shot walks him there (slice 20f of M4). A shot
// is paused, so the line of the free hand does not show: the hud tests hold its words.
test('is left by the grate over the well, and the end screen says that he is out', async ({
  page,
}) => {
  const { tick = 0 } = SHOTS['dungeon-exit'] ?? {};
  const game = await openGame(page, 'shot=dungeon-exit&width=640&height=360&atlas=2048&off=soft');
  await game.evaluate((hook) => hook.play([{ kind: 'interact', character: 0 }]));
  await game.evaluate((hook, to) => hook.frame(to), tick + 60);
  await expect(page.locator('#hud')).toContainText('Leaving');

  await game.evaluate((hook, to) => hook.frame(to), tick + 122);
  await expect(page.locator('#hud')).toContainText('You are out');
  await expect(page.locator('#hud')).toContainText('Wins 1 · Deaths 0');
  // Its side rooms were passed by.
  await expect(page.locator('#end')).toContainText('Treasure 0 of 2');
  await expect(page.locator('#end')).toContainText('Dungeon 1');
  await expect(page.getByRole('button', { name: 'This dungeon again' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Another dungeon' })).toBeVisible();
});

// He stands before the reliquary of a side room, as the shot walks him there (slice 20g of M4). What
// is taken is gone from the picture. The count shows with the end alone: the hud tests hold it.
test('has a reliquary in a side room, which is gone once it is taken', async ({ page }) => {
  const { tick = 0 } = SHOTS['dungeon-treasure'] ?? {};
  const game = await openGame(
    page,
    'shot=dungeon-treasure&width=640&height=360&atlas=2048&off=soft',
  );
  const before = await game.evaluate((hook) => hook.treasures() ?? []);
  expect(before.length).toBeGreaterThanOrEqual(2);
  expect(before.every(Boolean)).toBe(true);

  await game.evaluate((hook) => hook.play([{ kind: 'interact', character: 0 }]));
  await game.evaluate((hook, to) => hook.frame(to), tick + 40);

  const after = await game.evaluate((hook) => hook.treasures() ?? []);
  expect(after.filter((drawn) => !drawn)).toHaveLength(1);
  await expect(page.locator('#end')).toBeHidden();
});

test('opens another dungeon on N, by a page of its own', async ({ page }) => {
  await openGame(page, 'dungeon=1&width=640&height=360&atlas=2048&off=soft&seed=4');

  await page.keyboard.press('KeyN');

  await page.waitForURL(
    (url) => url.searchParams.get('dungeon') !== '1' && !url.searchParams.has('seed'),
  );
  await page.waitForFunction(() => window.__mastema !== undefined);
});
