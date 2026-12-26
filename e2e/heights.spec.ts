import { expect, type JSHandle } from '@playwright/test';

import type { DebugHook } from '../apps/game/src/debug-hook';
import { SHOTS } from '../apps/game/src/debug/shots';
import { openGame, spotsOf } from './game';
import { test } from './test';

// Heights in the game (docs/milestones/m4.md, slice 7): `?room=heights`.

/** The Warrior's id in the room of the heights. */
const WARRIOR = 0;

/**
 * Where the Warrior's figure is drawn, and how far up the canvas from the floor at 0 m straight below
 * it, as a share of the height of the canvas.
 */
async function figure(game: JSHandle<DebugHook>): Promise<{ y: number; raised: number }> {
  const at = await game.evaluate((hook, id) => hook.shown()?.[id]?.at, WARRIOR);
  if (!at) throw new Error('The Warrior is not drawn');
  const [feet, below] = await spotsOf(game, [at, { ...at, y: 0 }]);
  if (!feet || !below) throw new Error('There are two spots');
  return { y: at.y, raised: below.y - feet.y };
}

test('walks up the stair, and his figure stands higher on the canvas', async ({ page }) => {
  const shot = SHOTS['heights-stair'];
  if (!shot) throw new Error('There is no shot of the stair');

  const atTheFoot = await openGame(page, 'room=heights&width=640&height=360&paused=1&seed=1');
  await atTheFoot.evaluate((hook) => hook.frame(1));
  const before = await figure(atTheFoot);

  const game = await openGame(page, 'shot=heights-stair&width=640&height=360');
  await game.evaluate((hook) => hook.frame(hook.tick));
  const after = await figure(game);

  expect(await game.evaluate((hook) => hook.tick)).toBe(shot.tick);
  expect(before).toEqual({ y: 0, raised: 0 });
  expect(after.y).toBeCloseTo(19 * 0.125, 9);
  // 2.4 m up, on a picture that is some 16 m high.
  expect(after.raised).toBeGreaterThan(0.1);
});
