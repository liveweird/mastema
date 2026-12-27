// What the scripts that have the player in the measure share: who is nearest, what he knows of how
// the foes stood as the fight began, whether he has been noticed, and what an opening is. What needs
// a foe's true place says so.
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

import type { Script } from './batch';

/** How far a foe turns, as the cosine of 5 degrees, or moves, in metres, before it shows. */
const TURNED = Math.cos(Math.PI / 36);
const MOVED = 0.1;
/** For how long at most he opens, in ticks: then the bot has him, whatever held him. */
export const GIVES_UP = 60 * 60;

/** Where a foe stands as he takes note of it, which way it faces, and what its kind shows of it. */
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

/** Whether nothing stands between his eyes and the middle of one of this height at a place. */
export function hasLine(sim: Sim, height: number, place: Point): boolean {
  const he = sim.characters[0];
  if (!he) return false;
  const { position, stats } = he;
  return surroundingsOf(sim).world.lineOfSight(
    { x: position.x, y: position.y + stats.eyeHeight, z: position.z },
    { x: place.x, y: place.y + height / 2, z: place.z },
  );
}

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

/**
 * One opening, on the foes as he knew them when he began it: the first of them is the one that he
 * goes for. It lasts until he is noticed or his blow is done with.
 */
export interface Opening {
  /** The commands of the next tick, or `null` once it is over and the bot is to have him. */
  readonly give: (sim: Sim) => readonly Command[] | null;
  /** Called after each tick, also after the last, for what happened in it. */
  readonly seen: (sim: Sim) => void;
  /** Whether the blow that it opens with struck one who had not been alerted to him. */
  readonly cameOff: () => boolean;
  /** Whether there is no way to make it from where he began it. */
  readonly barred: boolean;
}

/** Makes an opening as of now. `noticed` says whether he has been noticed since it began. */
export type Opens = (sim: Sim, posts: readonly Post[], noticed: (sim: Sim) => boolean) => Opening;

/** The script of one fight: one opening on the foes as they stand, and then the bot has him. */
export function openingScript(opens: Opens): Script {
  let opening: Opening | undefined;
  let handed = false;
  return {
    player: (sim) => {
      if (handed) return [];
      if (sim.tick === 0) {
        const posts = postsOf(sim);
        const health = describeCombat(sim, 0).health;
        opening = opens(sim, posts, (now) => isNoticed(now, posts, health));
      }
      const given = opening?.give(sim);
      if (given) return given;
      handed = true;
      return handToBot(sim);
    },
    seen: (sim) => opening?.seen(sim),
    cameOff: () => opening?.cameOff() ?? false,
  };
}

/** The living foe that is nearest to him, where it is: not what he knows of it. */
export function nearestFoe(sim: Sim): Sim['characters'][number] | undefined {
  const [he, ...others] = sim.characters;
  if (!he) throw new Error('Nobody is there to fight');
  return others
    .filter(({ id, stats }) => stats.side !== he.stats.side && describeCombat(sim, id).health > 0)
    .sort((a, b) => far(he.position, a.position) - far(he.position, b.position))[0];
}
