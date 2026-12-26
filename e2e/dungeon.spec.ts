import { expect } from '@playwright/test';

import { openGame } from './game';
import { test } from './test';

// A generated dungeon in the game (docs/milestones/m4.md, slice 14): `?dungeon=1`.

test('opens a dungeon, with the Warrior drawn at its start', async ({ page }) => {
  const game = await openGame(page, 'dungeon=1&width=640&height=360&paused=1&atlas=2048&off=soft');

  await game.evaluate((hook) => hook.frame(1));

  const [him] = await game.evaluate((hook) => hook.state().characters);
  // The mark `start` of this dungeon, on its lowest storey.
  expect(him).toMatchObject({ character: 'warrior', position: { x: -22, y: 0, z: 34 } });
  expect(await game.evaluate((hook) => hook.shown()?.[0]?.share)).toBe(1);
  // Every door of it is shut, the way out too.
  const doors = await game.evaluate((hook) => hook.doors() ?? []);
  expect(doors.length).toBeGreaterThanOrEqual(3);
  expect(doors.every(({ shut }) => shut)).toBe(true);
});
