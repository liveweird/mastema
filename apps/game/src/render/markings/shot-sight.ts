// What the player's shot would meet: how far out his line ends, and whom the ring lies under, whole
// or in parts. The simulation answers; here is what the player may be told of it. No engine here, so
// that tests run it in Node.
import type { Skill } from '@mastema/contracts';
import {
  arrowsOf,
  type AskedShot,
  foreseeShot,
  inHandOf,
  type Sim,
  type SimCharacter,
} from '@mastema/sim';

import type { Pose } from '../../duel';
import type { PlayerView } from '../view';
import type { Drawn } from './aim-line';

/** How far beyond his body the ring of an enemy lies, in metres. */
const BEYOND = 0.15;

/** The ring under an enemy. */
export interface ShotRing {
  /** Where he is drawn: the floor at his feet. */
  x: number;
  y: number;
  z: number;
  /** In metres. */
  radius: number;
  /** How much of him is drawn, from 0 to 1. */
  share: number;
  /** Whole where the shot is sure to be on him if he stands still; else in parts. */
  whole: boolean;
}

export interface ShotSight {
  /** How far out along the floor the line ends, in metres. */
  end: number;
  /** Whether a ring lies under an enemy. */
  ringed: boolean;
  readonly ring: ShotRing;
}

export const createShotSight = (): ShotSight => ({
  end: 0,
  ringed: false,
  ring: { x: 0, y: 0, z: 0, radius: 0, share: 0, whole: false },
});

/** The skill of a character that is drawn, if it shoots. */
function shotOf({ skills }: SimCharacter, id: string): Skill | null {
  // A loop, for a frame allocates nothing.
  for (const skill of skills) {
    if (skill.id === id) return skill.aim.kind === 'line' && skill.ammunition ? skill : null;
  }
  return null;
}

/**
 * Whether he has what the shot takes: an arrow for it, and no torch in the hand that it needs. A
 * cooldown or a want of energy passes while he aims, so neither takes the ring away.
 */
function canLoose(sim: Sim, archer: number, { ammunition, needsHand }: Skill): boolean {
  if (arrowsOf(sim, archer, ammunition) === 0) return false;
  if (needsHand) for (const light of sim.lights) if (inHandOf(light) === archer) return false;
  return true;
}

/**
 * Returns a function that writes into `out` what the shot would meet that the player places or draws:
 * `drawn` is its line, `aim` the point that he aims at, `part` how far the frame is into the next
 * tick. It returns false, and leaves no ring, for what is no shot that is being drawn. Of one whom
 * the view does not show it tells nothing: the line runs through him.
 */
export function createShotReader(
  view: Pick<PlayerView, 'live' | 'share' | 'poseOf'>,
): (
  sim: Sim,
  archer: number,
  drawn: Drawn,
  aim: { readonly x: number; readonly z: number } | null,
  part: number,
  out: ShotSight,
) => boolean {
  // Filled anew for each question, so that a frame allocates nothing.
  let at = 1;
  const way = { x: 1, z: 0 };
  const asked: { -readonly [key in keyof AskedShot]: AskedShot[key] } = {
    archer: 0,
    skill: undefined as never,
    from: { x: 0, y: 0, z: 0 },
    way,
    aim: null,
    told: (id) => view.live(id) && view.share(id, at) > 0,
  };
  const answer = { reach: 0, target: -1, sure: false };
  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 0, facingZ: 1 };

  return (sim, archer, { skill, phase, area }, aim, part, out) => {
    out.ringed = false;
    const he = sim.characters[archer];
    const shot = he && phase === 'windup' ? shotOf(he, skill) : null;
    if (!he || !shot) return false;
    at = part;
    way.x = area.dirX;
    way.z = area.dirZ;
    asked.archer = archer;
    asked.skill = shot;
    asked.from = area;
    asked.aim = aim;
    const { reach, target, sure } = foreseeShot(sim, asked, answer);
    out.end = reach;

    const other = sim.characters[target];
    // A friend in the way ends the line, and has no ring. Nor has a shot that he has no arrow or no hand for.
    if (!other || other.stats.side === he.stats.side) return true;
    if (!canLoose(sim, archer, shot)) return true;
    const { ring } = out;
    view.poseOf(target, part, pose);
    ring.x = pose.x;
    ring.y = pose.y;
    ring.z = pose.z;
    ring.radius = other.stats.radius + BEYOND;
    ring.share = view.share(target, part);
    ring.whole = sure;
    out.ringed = true;
    return true;
  };
}
