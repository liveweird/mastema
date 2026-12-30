// Fire in the real room `fire`, with the real numbers (docs/design/light.md#things-that-burn): a
// barrel that catches is news to whoever sees it, and those who fight about barrels that burn get
// where they are going.
import type { Room } from '@mastema/contracts';
import {
  awareness,
  burnableOf,
  type Command,
  createSim,
  describeSenses,
  type Sim,
  step,
} from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../apps/game/src/content';
import { setupOf } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import { FakeWorld } from '../packages/sim/src/testing/fake-world';

const room: Room = entry(ROOMS, 'fire');
const WARRIOR = 0;
const GOBLIN = 1;
const interact: Command = { kind: 'interact', character: WARRIOR };

/**
 * The room with the Warrior before the first of the two barrels, his torch lit, and one goblin with
 * its own brain facing him from this place.
 */
function scene(seed: number, x: number, z: number): Sim {
  const [warrior] = room.spawns;
  if (!warrior) throw new Error('The room has no spawn');
  const changed: Room = {
    ...room,
    lights: room.lights.map((light, i) => (i === 0 ? { ...light, lit: true } : light)),
    spawns: [
      { ...warrior, position: { x: -1, y: 0, z: 1 }, facing: 90 },
      {
        character: 'goblin-skirmisher',
        control: 'brain',
        personality: 'goblin-skirmisher',
        position: { x, y: 0, z },
        facing: (Math.atan2(1 - z, -1 - x) * 180) / Math.PI,
      },
    ],
  };
  const world = new FakeWorld(boxesOf(changed, PIECES, BURNABLES));
  return createSim({ ...setupOf(changed, seed), world });
}

const run = (sim: Sim, ticks: number, ...commands: Command[]): void => {
  step(sim, commands);
  for (let tick = 1; tick < ticks; tick++) step(sim);
};

const apart = (sim: Sim): number => {
  const [a, b] = sim.characters;
  return a && b ? Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z) : NaN;
};

describe('a barrel that burns in the room of fire', () => {
  it('is a light that a goblin did not expect', () => {
    const sim = scene(1, -6, -4.5);
    /** The first of the dark lights that are there for the things that burn. */
    const spare = room.lights.length;

    run(sim, 30);
    expect(describeSenses(sim, GOBLIN).lights[spare]?.tick).toBe(0);
    run(sim, 90, interact);

    expect(burnableOf(sim, 1)).toMatchObject({ stage: 'burning', light: spare });
    expect(describeSenses(sim, GOBLIN).lights[spare]?.tick).toBeGreaterThan(0);
  });

  // Behind the barrel that he sets alight, and so through or round its flames.
  it.each([1, 2, 3, 4])(
    'does not stop a goblin that comes for him from behind it (seed %i)',
    (seed) => {
      const sim = scene(seed, -1, 4.8);
      let nearest = apart(sim);

      run(sim, 90, interact);
      for (let tick = 0; tick < 900; tick++) {
        step(sim);
        if (!sim.characters[GOBLIN]?.dead) nearest = Math.min(nearest, apart(sim));
      }

      expect(burnableOf(sim, 1)?.stage).toBe('burnt');
      // It has come to him, or fire was its end.
      expect(nearest < 2 || sim.characters[GOBLIN]?.dead).toBe(true);
    },
  );

  // It has no way onto the barrel, where the light is: it looks about, gives up, and is as before.
  it('leaves a goblin that saw only its light to give up in the end', () => {
    const sim = scene(1, -6, -4.5);

    run(sim, 1500, interact);

    expect(awareness(sim, GOBLIN, WARRIOR).stage).not.toBe('alerted');
    expect(describeSenses(sim, GOBLIN).noticed).toEqual([]);
  });
});
