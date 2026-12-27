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
  type Point,
  type Sim,
  type Waypoint,
} from '@mastema/sim';

import { entry, SKILLS } from '../../src/content';
import type { Script } from './batch';
import {
  far,
  GIVES_UP,
  handToBot,
  isNoticed,
  type Post,
  postsOf,
  surroundingsOf,
} from './scripted';

const BLOW = 'backstab';
/** How far behind a foe he goes before he creeps up to it, in metres: the first that he can get to. */
const BEHIND = [4, 3, 2.5, 2, 1.5];
/** How far before its reach he asks for his blow, in metres: he creeps on while it winds up. */
const CREEPS = 0.3;
/** So near to a waypoint, in metres, he is there. */
const THERE = 0.1;

/** The waypoints to the first place behind its mark that a way leads to, or none. */
function wayBehind(sim: Sim, { position, facing }: Post): Waypoint[] {
  const { paths } = surroundingsOf(sim);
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
    posts = postsOf(sim);
    [mark] = posts;
    if (mark) way = wayBehind(sim, mark);
    health = describeCombat(sim, 0).health;
  };

  const leave = (sim: Sim): readonly Command[] => {
    handed = true;
    return handToBot(sim);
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
      if (isNoticed(sim, posts, health) || (asked && struck) || sim.tick >= GIVES_UP) {
        return leave(sim);
      }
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
