import { expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { boxesOf } from '../src/world/pieces';
import { createWorld } from '../src/world/world';

it('the world of a room blocks sight and bodies alike, until it is destroyed', async () => {
  const world = await createWorld(boxesOf(entry(ROOMS, 'duel'), PIECES, BURNABLES));
  const body = { radius: 0.4, height: 1.8 };
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };
  // From the Warrior's start towards the pillar at (1, -1.5), and past it.
  const start = { x: 7, y: 0, z: -1.5 };
  const eyes = { ...start, y: 1.6 };

  expect(world.sweep(body, start, { x: -5, y: 0, z: -1.5 }, hit)).toBe(true);
  // The pillar's face is at 1.6, and the body stops its radius short of it.
  expect(7 - 12 * hit.fraction).toBeCloseTo(2, 9);
  expect(hit.normalX).toBe(1);
  expect(world.lineOfSight(eyes, { x: -5, y: 1.6, z: -1.5 })).toBe(false);

  expect(world.sweep(body, start, { x: 7, y: 0, z: 3 }, hit)).toBe(false);
  expect(world.lineOfSight(eyes, { x: 7, y: 1.6, z: 3 })).toBe(true);

  world.destroy();
  expect(() => world.lineOfSight(eyes, start)).toThrow('destroyed');
});
