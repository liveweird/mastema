// A goblin that flees into a pocket, with the real rooms and numbers: it does not turn to and fro
// there. In these two fights the bot drives an archer's comrade into one.
import { describe, expect, it } from 'vitest';

import { describeBrain, step } from '@mastema/sim';

import { BURNABLES, entry, FIGHTS, PIECES } from '../apps/game/src/content';
import { createFight, roomOf } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import { createWorld } from '../apps/game/src/world/world';
import { withBot } from '../apps/game/test/difficulty/batch';

/** The goblin that runs. */
const GOBLIN = 1;

describe('a goblin in flight', () => {
  it.each([1573, 1406])('does not tremble in the pocket of seed %i', async (seed) => {
    const room = withBot(roomOf(entry(FIGHTS, 'skirmisher-and-archer')));
    const world = await createWorld(boxesOf(room, PIECES, BURNABLES));
    try {
      const sim = createFight(room, seed, world);
      const body = sim.characters[GOBLIN];
      if (!body) throw new Error('There is no goblin');
      let flights = 0;
      let row = 0;
      let most = 0;
      let last = { x: 0, z: 0 };
      let way = { x: 0, z: 0 };
      for (let tick = 0; tick < 90 * 60; tick += 1) {
        step(sim);
        const flees = describeBrain(sim, GOBLIN).decision?.flees ?? false;
        const move = { x: body.position.x - last.x, z: body.position.z - last.z };
        last = { x: body.position.x, z: body.position.z };
        for (const event of sim.events) {
          if (event.kind === 'fled' && event.character === GOBLIN) flights += 1;
        }
        if (!flees) {
          row = 0;
          way = { x: 0, z: 0 };
          continue;
        }
        row = move.x * way.x + move.z * way.z < 0 ? row + 1 : 0;
        most = Math.max(most, row);
        way = move;
      }

      expect(flights).toBeGreaterThan(0);
      expect(most).toBeLessThan(5);
    } finally {
      world.destroy();
    }
  });
});
