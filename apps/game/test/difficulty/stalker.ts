// The opening of the Rogue as a script (docs/milestones/m5.md, section 4). He sneaks along the paths
// to a place behind the nearest foe, creeps up, asks for Backstab, and from then on the bot has him
// (`handOver`). He is noticed when his own senses show him that a foe turns, moves or does something,
// or when he is hurt: then the bot has him at once. He knows the way, that is, where each foe stands
// and which way it faces as the fight begins. Else he reads what his character knows, one reaction
// late, and never what a foe has noticed. He gives commands alone.
import {
  actionOf,
  type Command,
  describeCombat,
  type PathQuery,
  type Point,
  recall,
  type Sim,
  type Waypoint,
} from '@mastema/sim';
import { handOver } from '@mastema/sim/testing';

import { entry, SKILLS } from '../../src/content';
import type { Script } from './batch';

const BLOW = 'backstab';
/** How far behind a foe he goes before he creeps up to it, in metres: the first that he can get to. */
const BEHIND = [4, 3, 2.5, 2, 1.5];
/** How far before its reach he asks for his blow, in metres: he creeps on while it winds up. */
const CREEPS = 0.3;
/** So near to a waypoint, in metres, he is there. */
const THERE = 0.1;
/** How far a foe turns, as the cosine of 5 degrees, or moves, in metres, before it shows. */
const TURNED = Math.cos(Math.PI / 36);
const MOVED = 0.1;
/** For how long at most he comes up on it, in ticks: then the bot has him, whatever held him. */
const GIVES_UP = 60 * 60;

/** Where a foe stands as the fight begins, and which way it faces. */
interface Post {
  readonly id: number;
  readonly radius: number;
  readonly position: Point;
  readonly facing: { readonly x: number; readonly z: number };
}

const far = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Those of the other side, as they stand now. */
function postsOf({ characters }: Sim): Post[] {
  const side = characters[0]?.stats.side;
  return characters
    .filter(({ stats }) => stats.side !== side)
    .map(({ id, stats, position, facing }) => ({
      id,
      radius: stats.radius,
      position: { ...position },
      facing: { x: facing.x, z: facing.z },
    }));
}

/** Whether he can see or hear that one of them is not as it was. */
function isStirred(sim: Sim, { id, position, facing }: Post): boolean {
  const known = recall(sim, 0, id);
  // One that stands makes no noise: what he hears of it, it does.
  if (!known.seen) return known.heard;
  const turned = known.facing.x * facing.x + known.facing.z * facing.z < TURNED;
  return turned || known.action !== 'none' || far(known.place, position) > MOVED;
}

/** The waypoints to the first place behind its mark that a way leads to, or none. */
function wayBehind(sim: Sim, { position, facing }: Post): Waypoint[] {
  const { paths } = sim as Sim & { readonly paths: PathQuery };
  const he = sim.characters[0];
  if (!he) throw new Error('Nobody is there to stalk');
  const way: Waypoint[] = [];
  for (const back of BEHIND) {
    const behind = {
      x: position.x - facing.x * back,
      y: position.y,
      z: position.z - facing.z * back,
    };
    const count = paths.route(he.stats.radius, he.position, behind, way);
    const last = way[count - 1];
    if (last && far(last, behind) <= THERE) return way.slice(0, count);
  }
  return [];
}

export function createStalker(): Script {
  let posts: readonly Post[] = [];
  let mark: Post | undefined;
  let way: Waypoint[] = [];
  let health = 0;
  let asked = false;
  let handed = false;
  /** Whether his blow has been struck, or is not going to be. */
  let over = false;
  let cameOff = false;

  const begin = (sim: Sim): void => {
    const he = sim.characters[0];
    if (!he) throw new Error('Nobody is there to stalk');
    posts = postsOf(sim);
    // The nearest, and of two as near the one with the lesser z: the list decides nothing.
    [mark] = [...posts].sort(
      (a, b) =>
        far(he.position, a.position) - far(he.position, b.position) || a.position.z - b.position.z,
    );
    if (mark) way = wayBehind(sim, mark);
    health = describeCombat(sim, 0).health;
  };

  const isNoticed = (sim: Sim): boolean =>
    describeCombat(sim, 0).health < health || posts.some((post) => isStirred(sim, post));

  const leave = (sim: Sim): readonly Command[] => {
    handed = true;
    handOver(sim, 0, 'brain');
    return [];
  };

  /** Sneaks towards a place. */
  const towards = (from: Point, to: Point): Command => ({
    kind: 'move',
    character: 0,
    x: to.x - from.x,
    z: to.z - from.z,
    pace: 'sneak',
  });

  return {
    player: (sim) => {
      if (handed) return [];
      if (sim.tick === 0) begin(sim);
      const he = sim.characters[0];
      if (!he || !mark) return leave(sim);
      const { kind, phase } = actionOf(sim, 0);
      const struck = kind !== 'attack' || phase === 'recovery';
      // Noticed, or his blow is done with.
      if (isNoticed(sim) || (asked && struck) || sim.tick >= GIVES_UP) return leave(sim);
      while (way[0] && far(he.position, way[0]) <= THERE) way.shift();
      const to = way[0] ?? mark.position;
      const given: Command[] = [towards(he.position, to)];
      if (!way[0]) {
        given.push({ kind: 'aim', character: 0, x: mark.position.x, z: mark.position.z });
        const { aim } = entry(SKILLS, BLOW);
        const reach = aim.kind === 'target' ? aim.reach : 0;
        if (!asked && far(he.position, mark.position) <= reach + mark.radius + CREEPS) {
          asked = true;
          given.push({ kind: 'use', character: 0, skill: BLOW });
        }
      }
      return given;
    },
    seen: (sim) => {
      if (!asked || over) return;
      for (const event of sim.events) {
        if (event.kind !== 'hit' || event.by !== 0 || event.skill !== BLOW) continue;
        cameOff = event.ambush;
        over = true;
      }
      // One blow alone is his: what the bot strikes after it is not.
      const { kind, phase } = actionOf(sim, 0);
      if (kind !== 'attack' || phase === 'recovery') over = true;
    },
    cameOff: () => cameOff,
  };
}
