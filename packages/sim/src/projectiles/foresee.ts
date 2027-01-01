// What a shot would meet, asked before it is loosed. It writes nothing of the run, draws no chance
// and allocates nothing, so whatever shows the shot may ask on every frame.
import type { Skill } from '@mastema/contracts';

import { ofCharacter, type RunningCharacter } from '../characters';
import type { RunningSim, Sim } from '../sim';
import type { Point } from '../world-query';
import { hasLitArrow } from './alight';
import { ammunitionOf } from './ammunition';
import { levelAt, meet, met, slopeTo, turned } from './course';

/** A shot that has not been loosed, as `foreseeShot` is asked about it. */
export interface AskedShot {
  /** The id of who would loose it. */
  readonly archer: number;
  /** His skill, which looses an ammunition. */
  readonly skill: Skill;
  /** The point of his feet. The picture may stand between two ticks. */
  readonly from: Point;
  /** The way of the shot along the floor, a unit vector. */
  readonly way: { readonly x: number; readonly z: number };
  /** The point that it is aimed at, or `null`. */
  readonly aim: { readonly x: number; readonly z: number } | null;
  /** Whether the asker may be told of a character. One that it may not is left out as if not there. */
  readonly told: (character: number) => boolean;
}

export interface ForeseenShot {
  /** How far out along the floor the shot ends, in metres. */
  reach: number;
  /** Whom it meets first, friend or foe, or -1 for nobody. */
  target: number;
  /** Whether it meets the same one, or nobody, wherever the scatter of the skill takes it. */
  sure: boolean;
}

/** The ways of the scatter that are flown besides the middle one, as shares of it. */
const SPREAD = [-1, -0.5, 0.5, 1] as const;

// Scratch, made once and written anew for each question, so that one allocates nothing.
const eye = { x: 0, y: 0, z: 0 };
const end = { x: 0, y: 0, z: 0 };
const way = { x: 0, z: 0 };
/** The shot that is asked about: how far it flies, and how far up for each metre along the floor. */
const course = { range: 0, slope: 0, length: 1 };
/** What is being asked, for `untold`. */
let asking: AskedShot;
const untold = (_sim: RunningSim, { id }: RunningCharacter): boolean => !asking.told(id);

/** Flies the shot from the eye, `degrees` off its way, into `met`. Returns whom it meets, or -1. */
function flown(sim: RunningSim, asked: AskedShot, degrees: number): number {
  const { range, slope, length } = course;
  turned(asked.way, degrees, way);
  end.x = eye.x + (way.x / length) * range;
  end.y = eye.y + (slope / length) * range;
  end.z = eye.z + (way.z / length) * range;
  meet(sim, eye, end, asked.archer, untold);
  const { struck, nearest, stone } = met;
  return struck && nearest <= stone ? struck.id : -1;
}

/**
 * Writes into `out` what the shot would meet if all stood as they stand now, and returns it. It
 * goes by the rules of the loosed arrow: from the eyes, sloped to the mark, or for one that burns to
 * a thing that burns, out to the range of the
 * ammunition, stopped by stone, by the bottom of the room and by bodies. Movement, a guard and a
 * dodge are not guessed at, and an enemy that the asker may not be told of is no mark either: where
 * the real shot is sloped to such a one, the answer does not say so.
 */
export function foreseeShot(sim: Sim, asked: AskedShot, out: ForeseenShot): ForeseenShot {
  const running = sim as RunningSim;
  const { rules } = running;
  const { archer, skill, from } = asked;
  out.reach = 0;
  out.target = -1;
  out.sure = true;
  if (!rules || skill.ammunition === null) return out;
  const { range } = ammunitionOf(rules, skill.ammunition);
  const who = ofCharacter(running.characters, archer);
  asking = asked;
  eye.x = from.x;
  eye.y = from.y + who.stats.eyeHeight;
  eye.z = from.z;
  const lit = hasLitArrow(running, archer);
  const at = levelAt(running, who, from, asked.aim, rules.combat.targetRadius, lit, asked.told);
  course.range = range;
  course.slope = slopeTo(from, eye.y, at);
  course.length = Math.sqrt(1 + course.slope * course.slope);

  out.target = flown(running, asked, 0);
  out.reach = (Math.min(met.nearest, met.stone, 1) * range) / course.length;
  const scatter = skill.aim.kind === 'line' ? skill.aim.scatter : 0;
  if (scatter === 0) return out;
  for (const share of SPREAD) {
    if (flown(running, asked, share * scatter) === out.target) continue;
    out.sure = false;
    break;
  }
  return out;
}
