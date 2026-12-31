// Whom one came with, in the room of the doors with its real numbers: one who began alone in its area
// neither calls nor flees, though another stands next door.
import { describe, expect, it } from 'vitest';

import { step } from '@mastema/sim';

import { BURNABLES, entry, FIGHTS, PIECES } from '../apps/game/src/content';
import { createFight, roomOf } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import { withBot } from '../apps/game/test/difficulty/batch';
import { FakeWorld } from '../packages/sim/src/testing/fake-world';

/**
 * How often anyone called or fled in the fights of five seeds, half a minute each, with the bot as
 * the Warrior. The second goblin stands where the fight puts it, or at `moved`.
 */
function play(moved?: { readonly x: number; readonly z: number }) {
  const fight = entry(FIGHTS, 'doors');
  const spawns = fight.spawns.map((spawn, place) =>
    place === 2 && moved ? { ...spawn, position: { ...spawn.position, ...moved } } : spawn,
  );
  const room = withBot(roomOf({ ...fight, spawns }));
  let called = 0;
  let fled = 0;
  for (let seed = 1; seed <= 5; seed += 1) {
    const sim = createFight(room, seed, new FakeWorld(boxesOf(room, PIECES, BURNABLES)));
    for (let tick = 0; tick < 30 * 60; tick += 1) {
      step(sim);
      for (const { kind } of sim.events) {
        if (kind === 'called') called += 1;
        else if (kind === 'fled') fled += 1;
      }
    }
  }
  return { called, fled };
}

describe('the two real skirmishers of the doors', () => {
  it('each began in an area of its own, so neither calls nor flees', () => {
    expect(play()).toEqual({ called: 0, fled: 0 });
  });

  it('call and flee when both began in one area', () => {
    // Beside the first, east of the wall.
    const { called, fled } = play({ x: 2, z: 0 });

    expect(called).toBeGreaterThan(0);
    expect(fled).toBeGreaterThan(0);
  });
});
