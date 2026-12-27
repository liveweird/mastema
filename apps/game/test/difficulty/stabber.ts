// A Rogue who only stabs: he goes at whoever is nearest, by the paths, and asks for Stab on every
// tick. He is what one must do better than (docs/milestones/m5.md, section 4). He has him for all of
// the fight.
import {
  type Command,
  describeCombat,
  type PathQuery,
  type Sim,
  type Waypoint,
} from '@mastema/sim';

import type { Script } from './batch';

/** So near to its foe, in metres, he stands. */
const NEAR = 1.2;

export function createStabber(): Script {
  const way: Waypoint[] = [];
  return {
    player: (sim: Sim): readonly Command[] => {
      const { paths } = sim as Sim & { readonly paths: PathQuery };
      const [he, ...others] = sim.characters;
      if (!he) throw new Error('Nobody is there to stab');
      const away = ({ x, z }: { x: number; z: number }): number =>
        Math.hypot(x - he.position.x, z - he.position.z);
      const [foe] = others
        .filter(
          ({ id, stats }) => stats.side !== he.stats.side && describeCombat(sim, id).health > 0,
        )
        .sort((a, b) => away(a.position) - away(b.position));
      if (!foe) return [];
      const near = away(foe.position) <= NEAR;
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
