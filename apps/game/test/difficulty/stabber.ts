// A Rogue who only stabs: he goes at whoever is nearest, by the paths, and asks for Stab on every
// tick. He is what one must do better than (docs/milestones/m5.md, section 4). He has him for all of
// the fight.
import type { Command, Sim, Waypoint } from '@mastema/sim';

import type { Script } from './batch';
import { far, nearestFoe, surroundingsOf } from './scripted';

/** So near to its foe, in metres, he stands. */
const NEAR = 1.2;

export function createStabber(): Script {
  const way: Waypoint[] = [];
  return {
    player: (sim: Sim): readonly Command[] => {
      const { paths } = surroundingsOf(sim);
      const [he] = sim.characters;
      if (!he) throw new Error('Nobody is there to stab');
      const foe = nearestFoe(sim);
      if (!foe) return [];
      const near = far(he.position, foe.position) <= NEAR;
      const count = near ? 0 : paths.route(he.stats.radius, he.position, foe.position, way);
      const next = count > 0 ? (way[0] ?? foe.position) : foe.position;
      return [
        { kind: 'aim', character: 0, x: foe.position.x, z: foe.position.z },
        {
          kind: 'move',
          character: 0,
          x: near ? 0 : next.x - he.position.x,
          z: near ? 0 : next.z - he.position.z,
          pace: 'run',
        },
        { kind: 'use', character: 0, skill: 'stab' },
      ];
    },
  };
}
