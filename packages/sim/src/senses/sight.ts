// What is seen: a line from the eyes to the middle of the other body, the cone in front, a little all
// around, and further the more light falls on the other (decision 16 of docs/milestones/m1.md). A
// thing is seen by the same rule.
import type { Character } from '@mastema/contracts';

import { cosDegrees } from '../angles';
import type { SimCharacter } from '../characters';
import { type Action, actionOf } from '../combat/actions';
import { isAlight } from '../fires';
import { lightLevelAt } from '../light';
import type { RunningSim } from '../sim';
import type { IWorldQuery, Point } from '../world-query';
import type { Doing } from './awareness';

/** One exactly on the edge of the cone is inside it, whatever the rounding. */
const ROUNDING = 1e-9;

// Scratch for one look, made once so that a tick allocates nothing.
const eyes = { x: 0, y: 0, z: 0 };
const middle = { x: 0, y: 0, z: 0 };

/** How far a body inside the cone is seen, at a light level from 0 to 1. */
export function sightRange({ lit, dark }: Character['sight'], level: number): number {
  return dark + (lit - dark) * level;
}

/** The farthest that a body or a thing is seen at all, in any light and on any side. */
export const farthestSight = ({ around, lit, dark }: Character['sight']): number =>
  Math.max(around, lit, dark);

/** Whether the way `x`, `z` on the floor is inside the cone of one who faces `facing`. */
function inCone({ facing, stats }: SimCharacter, x: number, z: number): boolean {
  const least = cosDegrees(stats.sight.cone / 2) - ROUNDING;
  return facing.x * x + facing.z * z >= least * Math.sqrt(x * x + z * z);
}

/** Whether `observer` sees `other`: the middle of its body. */
export function sees(sim: RunningSim, observer: SimCharacter, other: SimCharacter): boolean {
  return seesAt(sim, observer, other.position, other.stats.height / 2, other);
}

/** In `sim.levels`, for one whose light nobody has asked for on this tick. */
export const UNASKED = -1;

/**
 * The light level on the middle of a body: full on one who burns, whatever light he has. It costs a
 * ray for each lamp, so once a tick is enough.
 */
export function levelOn(sim: RunningSim, { id, position, stats }: SimCharacter): number {
  const known = sim.levels[id] ?? UNASKED;
  if (known !== UNASKED) return known;
  middle.x = position.x;
  middle.y = position.y + stats.height / 2;
  middle.z = position.z;
  const level = isAlight(sim, id) ? 1 : lightLevelAt(sim, middle);
  sim.levels[id] = level;
  return level;
}

/**
 * Whether `observer` sees what is `height` above `place`. A ray costs far more than the rest, so the
 * cheap questions come first: too far, out of the cone, one line of sight, and only then the light, a
 * ray for each lamp. `body` is whose middle that is, if it is one. The line is asked of `through`:
 * that of the light for a flame, which a door that burns does not hide.
 */
export function seesAt(
  sim: RunningSim,
  observer: SimCharacter,
  place: Point,
  height: number,
  body: SimCharacter | null = null,
  through: IWorldQuery = sim.world,
): boolean {
  const { sight, eyeHeight } = observer.stats;
  const x = place.x - observer.position.x;
  const y = place.y - observer.position.y;
  const z = place.z - observer.position.z;
  const far = Math.sqrt(x * x + y * y + z * z);
  if (far > farthestSight(sight)) return false;
  // Standing still too: it is the pace that he holds.
  const sneaks = body?.intent.pace === 'sneak';
  const around = sneaks ? sight.around * (sim.rules?.senses.sneakerAround ?? 1) : sight.around;
  if (far > around && !inCone(observer, x, z)) return false;

  eyes.x = observer.position.x;
  eyes.y = observer.position.y + eyeHeight;
  eyes.z = observer.position.z;
  middle.x = place.x;
  middle.y = place.y + height;
  middle.z = place.z;
  if (!through.lineOfSight(eyes, middle)) return false;

  // So near that no light is needed.
  if (far <= Math.max(around, Math.min(sight.lit, sight.dark))) return true;
  return far <= sightRange(sight, body ? levelOn(sim, body) : lightLevelAt(sim, middle));
}

const doing: Action = { kind: 'free', phase: null, skill: null };

/**
 * Writes what `other` can be seen to be doing: the skill it uses, its guard, a dodge, a feint or a
 * stagger. A fall shows as a stagger. Neither commitment, a parry window nor the time in which no hit
 * lands shows.
 */
export function writeDoing(sim: RunningSim, other: number, into: Doing): void {
  const { kind, phase, skill } = actionOf(sim, other, doing);
  if ((kind === 'attack' || kind === 'channel') && skill !== null) into.action = skill;
  else if (kind === 'fall') into.action = 'stagger';
  else into.action = kind === 'free' ? 'none' : kind;
  into.phase = phase ?? 'none';
}
