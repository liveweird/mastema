import { expect } from '@playwright/test';

import { openGame } from './game';
import { test } from './test';

// A generated dungeon in the game (docs/milestones/m4.md, slice 14): `?dungeon=1`.

test('opens a dungeon, with the Warrior drawn at its start', async ({ page }) => {
  const game = await openGame(page, 'dungeon=1&width=640&height=360&paused=1&atlas=2048&off=soft');

  await game.evaluate((hook) => hook.frame(1));

  const [him] = await game.evaluate((hook) => hook.state().characters);
  // The mark `start` of this dungeon, on its lowest storey.
  expect(him).toMatchObject({ character: 'warrior', position: { x: 38, y: 0, z: -8 } });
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
