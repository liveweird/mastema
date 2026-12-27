// A Hunter who only runs and shoots: he runs from whoever is nearest, and turns and looses a Quick
// Shot whenever he can and it is not upon him. Where he does not see it he goes towards it. He uses no
// other skill, and picks nothing up. He must not beat the top of a band (docs/milestones/m5.md,
// section 4). He has him for all of the fight, and reads where the foes are, as the stabber does, and
// not only what he knows of them: so it is the most that this trick can do.
import {
  actionOf,
  type Command,
  describeCombat,
  type Point,
  recall,
  refusalOf,
  type Sim,
  type Waypoint,
} from '@mastema/sim';

import type { Script } from './batch';
import { far, nearestFoe, surroundingsOf } from './scripted';

const SHOT = 'quick-shot';
/** So near a foe, from middle to middle in metres, he does not draw but runs. */
const TOO_NEAR = 2.5;
/** How far ahead he looks for a way out, in metres, and among how many ways round him. */
const STEP = 2;
const WAYS = 16;
/** For how long he keeps to a way out, in ticks: else he would turn to and fro between two. */
const KEEPS = 15;

/** Where he runs to: of the ways that he can walk straight, the one that ends furthest from them. */
function wayOut(sim: Sim, foe: Point): Point {
  const [he, ...others] = sim.characters;
  if (!he) throw new Error('Nobody is there to run');
  const { paths } = surroundingsOf(sim);
  const { position, stats } = he;
  const living = others.filter(({ id }) => describeCombat(sim, id).health > 0);
  const room = (at: Point): number => Math.min(...living.map((other) => far(other.position, at)));
  let best: Point = { x: 2 * position.x - foe.x, y: position.y, z: 2 * position.z - foe.z };
  let most = -Infinity;
  for (let way = 0; way < WAYS; way += 1) {
    const angle = (2 * Math.PI * way) / WAYS;
    const at = {
      x: position.x + STEP * Math.cos(angle),
      y: position.y,
      z: position.z + STEP * Math.sin(angle),
    };
    if (room(at) > most && paths.straight(stats, position, at)) {
      best = at;
      most = room(at);
    }
  }
  return best;
}

/** Whether nothing stands between his eyes and the middle of the foe. */
function hasLine(sim: Sim, foe: Sim['characters'][number]): boolean {
  const he = sim.characters[0];
  if (!he) return false;
  const { position, stats } = he;
  return surroundingsOf(sim).world.lineOfSight(
    { x: position.x, y: position.y + stats.eyeHeight, z: position.z },
    { x: foe.position.x, y: foe.position.y + foe.stats.height / 2, z: foe.position.z },
  );
}

export function createRunner(): Script {
  const way: Waypoint[] = [];
  let out: Point = { x: 0, y: 0, z: 0 };

  /** Goes along `to`, and looks at `at`. */
  const go = (from: Point, to: Point, at: Point): Command[] => [
    { kind: 'aim', character: 0, x: at.x, z: at.z },
    { kind: 'move', character: 0, x: to.x - from.x, z: to.z - from.z, pace: 'run' },
  ];

  return {
    player: (sim: Sim): readonly Command[] => {
      const [he] = sim.characters;
      const foe = nearestFoe(sim);
      if (!he || !foe) return [];
      const { position, stats } = he;
      if (sim.tick % KEEPS === 0) out = wayOut(sim, foe.position);
      const { kind, phase } = actionOf(sim, 0);
      if (kind === 'attack' && phase !== 'recovery') return go(position, out, foe.position);
      if (far(position, foe.position) <= TOO_NEAR) return go(position, out, out);
      if (!recall(sim, 0, foe.id).seen) {
        const count = surroundingsOf(sim).paths.route(stats.radius, position, foe.position, way);
        const next = count > 0 ? (way[0] ?? foe.position) : foe.position;
        return go(position, next, next);
      }
      const begins = kind === 'free' && refusalOf(sim, 0, SHOT) === null && hasLine(sim, foe);
      if (!begins) return go(position, out, out);
      return [...go(position, out, foe.position), { kind: 'use', character: 0, skill: SHOT }];
    },
  };
}
