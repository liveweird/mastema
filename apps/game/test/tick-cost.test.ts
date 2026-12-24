// What a tick costs with a crowd in the catacomb, the largest room. It is printed, and it must stay
// a small part of the 16,667 µs of a frame.
import { expect, it } from 'vitest';

import { entry, PIECES, ROOMS } from '../src/content';
import { boxesOf } from '../src/world/pieces';
import { createWorld } from '../src/world/world';
import { fightOut, withBot } from './difficulty/batch';

/** In microseconds a tick. A busy machine, under coverage, stays far below it. */
const MOST = 1000;
/** Where six more goblins stand, beside the room's own. */
const MORE = [
  [-6, 4],
  [-8.5, 0],
  [-8.5, -4.5],
  [-8.5, 4.5],
  [-4, -4.5],
  [-4, 4.5],
] as const;
/** How many fights are timed. Only the fastest counts: a busy machine slows a fight, never speeds it. */
const FIGHTS = 9;

it('8 in the catacomb cost less than 1,000 µs a tick', async () => {
  const room = entry(ROOMS, 'catacomb');
  const [, goblin] = room.spawns;
  if (!goblin) throw new Error('The catacomb has no goblin');
  const crowd = withBot({
    ...room,
    spawns: [...room.spawns, ...MORE.map(([x, z]) => ({ ...goblin, position: { x, y: 0, z } }))],
  });
  expect(crowd.spawns).toHaveLength(8);

  const world = await createWorld(boxesOf(crowd, PIECES));
  try {
    // The first fight also pays for the compiling of the code.
    fightOut(crowd, 1, world);
    const costs = Array.from({ length: FIGHTS }, (_, index) => {
      const start = performance.now();
      const { ticks } = fightOut(crowd, index + 2, world);
      return ((performance.now() - start) * 1000) / ticks;
    });
    const cost = Math.min(...costs);
    process.stdout.write(`\n8 in the catacomb: ${cost.toFixed(0)} µs a tick\n`);

    expect(cost).toBeLessThan(MOST);
  } finally {
    world.destroy();
  }
});
