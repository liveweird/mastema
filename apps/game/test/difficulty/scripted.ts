// What the scripts that have the player in the measure share: who is nearest, what he knows of how
// the foes stood as the fight began, and whether he has been noticed. What needs a foe's true place
// says so.
import {
  type Command,
  describeCombat,
  type IWorldQuery,
  type PathQuery,
  type Point,
  recall,
  type Sim,
} from '@mastema/sim';
import { handOver } from '@mastema/sim/testing';

/** How far a foe turns, as the cosine of 5 degrees, or moves, in metres, before it shows. */
const TURNED = Math.cos(Math.PI / 36);
const MOVED = 0.1;
/** For how long at most he opens, in ticks: then the bot has him, whatever held him. */
export const GIVES_UP = 60 * 60;

/** Where a foe stands as the fight begins, which way it faces, and what its kind shows of it. */
export interface Post {
  readonly id: number;
  readonly radius: number;
  readonly height: number;
  readonly position: Point;
  readonly facing: { readonly x: number; readonly z: number };
}

export const far = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/** The ways through the room of a run, and what stands in them. */
export const surroundingsOf = (sim: Sim) =>
  sim as Sim & { readonly paths: PathQuery; readonly world: IWorldQuery };

/**
 * Those of the other side, as they stand now: the nearest first, and of two as near the one with the
 * lesser z, for the list decides nothing.
 */
export function postsOf({ characters }: Sim): Post[] {
  const he = characters[0];
  if (!he) throw new Error('Nobody is there to open');
  return characters
    .filter(({ stats }) => stats.side !== he.stats.side)
    .map(({ id, stats, position, facing }) => ({
      id,
      radius: stats.radius,
      height: stats.height,
      position: { ...position },
      facing: { x: facing.x, z: facing.z },
    }))
    .sort(
      (a, b) =>
        far(he.position, a.position) - far(he.position, b.position) || a.position.z - b.position.z,
    );
}

/** Whether he can see or hear that one of them is not as it was. */
function isStirred(sim: Sim, { id, position, facing }: Post): boolean {
  const known = recall(sim, 0, id);
  // One that stands makes no noise: what he hears of it, it does.
  if (!known.seen) return known.heard;
  const turned = known.facing.x * facing.x + known.facing.z * facing.z < TURNED;
  return turned || known.action !== 'none' || far(known.place, position) > MOVED;
}

/** Whether he is hurt, or one of them is stirred. `health` is what he began with. */
export const isNoticed = (sim: Sim, posts: readonly Post[], health: number): boolean =>
  describeCombat(sim, 0).health < health || posts.some((post) => isStirred(sim, post));

/** Gives him to the bot, for the rest of the fight. The script has nothing more to command. */
export function handToBot(sim: Sim): readonly Command[] {
  handOver(sim, 0, 'brain');
  return [];
}

/** The living foe that is nearest to him, where it is: not what he knows of it. */
export function nearestFoe(sim: Sim): Sim['characters'][number] | undefined {
  const [he, ...others] = sim.characters;
  if (!he) throw new Error('Nobody is there to fight');
  return others
    .filter(({ id, stats }) => stats.side !== he.stats.side && describeCombat(sim, id).health > 0)
    .sort((a, b) => far(he.position, a.position) - far(he.position, b.position))[0];
}
