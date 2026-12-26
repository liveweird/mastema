// How a brain finds its way without a path: straight at where it wants to go, and round what is in
// the way: the walls and the edges, which it asks the world (`floor.ts`), the fires, and the bodies
// that it knows of. And the way of its dodge, by which it never goes over an edge.
import { cosDegrees, sinDegrees } from '../angles';
import type { SweepHit } from '../world-query';
import { createWalked, floorWalk } from './floor';
import type { Mind } from './mind';
import { pastBodies } from './others';
import type { Move, View } from './view';

/** How far ahead it looks for walls, in metres. */
export const AHEAD = 1.2;
/** The turns away from the straight way that it tries on one side, in degrees, the least first. */
const TURNS = [20, 40, 60, 80, 100].map((angle) => ({
  cos: cosDegrees(angle),
  sin: sinDegrees(angle),
}));
/** The last resorts, once neither side is free. */
const BACK = [130, 160, 180].map((angle) => ({ cos: cosDegrees(angle), sin: sinDegrees(angle) }));

export interface Way {
  x: number;
  z: number;
}

/** The ways to dodge, as turns from straight back towards the side it circles to, in degrees. */
const DODGES = [50, 0, -50, 90, -90].map((angle) => ({
  cos: cosDegrees(angle),
  sin: sinDegrees(angle),
}));

// Scratch, made once so that a tick allocates nothing.
const to = { x: 0, y: 0, z: 0 };
const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
const flame: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
const end: Way = { x: 0, z: 0 };
const walked = createWalked();
const slid = createWalked();
const contact = { x: 0, y: 0, z: 0 };

/** Writes into `walked` how far its body gets along its floor, on its feet or `thrown`. */
function walk({ own, world }: View, x: number, z: number, length: number, thrown = false): void {
  floorWalk(world, own.radius, own.height, own.position, x, z, length, walked, thrown);
  if (walked.fraction < 1) {
    hit.normalX = walked.normalX;
    hit.normalZ = walked.normalZ;
  }
}

/**
 * How much of `length` metres along a unit vector its body can go, from 0 to 1. `goal` is the place
 * that it walks to, as seen from its body, if there is one.
 */
export function clearance(
  view: View,
  x: number,
  z: number,
  length: number,
  goal: Readonly<Way> | null = null,
): number {
  const { own, paths } = view;
  to.x = own.position.x + x * length;
  to.y = own.position.y;
  to.z = own.position.z + z * length;
  walk(view, x, z, length);
  const walls = walked.fraction;
  const fire = paths?.untilFire(own.position, to, flame) ?? 1;
  if (fire < walls) {
    hit.normalX = flame.normalX;
    hit.normalZ = flame.normalZ;
  }
  return pastBodies(view, x, z, length, Math.min(walls, fire), hit, goal);
}

/** Whether it is an edge that stops its body on a walk of this length. */
export function isEdged(view: View, x: number, z: number, length: number): boolean {
  walk(view, x, z, length);
  return walked.edge;
}

/**
 * Whether a dodge or a leap of `length` metres along a unit vector would carry it over an edge:
 * straight on, or as it slides along the wall or the body that it meets. It stops at neither. Nor may
 * it end with no ground under its middle, from which one so thrown falls.
 */
export function carriesOff(view: View, x: number, z: number, length: number): boolean {
  const { own, world } = view;
  walk(view, x, z, length, true);
  if (walked.edge) return true;
  const stop = pastBodies(view, x, z, length, walked.fraction, hit, null);
  if (stop >= 1) return walked.hangs;
  // As the movement slides: what goes into the surface is lost, and it never turns back.
  const into = x * hit.normalX + z * hit.normalZ;
  const alongX = x - into * hit.normalX;
  const alongZ = z - into * hit.normalZ;
  const long = Math.sqrt(alongX * alongX + alongZ * alongZ);
  if (long === 0 || alongX * x + alongZ * z <= 0) {
    // It stops there: on what?
    walk(view, x, z, length * stop, true);
    return walked.hangs;
  }
  contact.x = own.position.x + x * length * stop;
  contact.y = walked.y;
  contact.z = own.position.z + z * length * stop;
  const rest = (1 - stop) * length * long;
  floorWalk(world, own.radius, own.height, contact, alongX / long, alongZ / long, rest, slid, true);
  return slid.edge || slid.hangs;
}

/**
 * Whether the leap of a skill towards its enemy would carry it over an edge, though it first creeps
 * on for so many ticks of its windup (decision 32 of docs/milestones/m4.md).
 */
export const leapsOff = (view: View, { leap, creep }: Move, creeps: number): boolean =>
  leap > 0 && carriesOff(view, view.towards.x, view.towards.z, leap + creep * creeps);

/**
 * Writes into `out` the way of a dodge from what comes along `towards`: the first that has room for
 * all of it, or else the one with the most. A way over an edge is none. Returns false when every way
 * leads over one.
 */
export function dodgeWay(view: View, side: number, towards: Readonly<Way>, out: Way): boolean {
  const { own } = view;
  let most = -1;
  for (const { cos, sin } of DODGES) {
    const x = -(towards.x * cos - towards.z * sin * side);
    const z = -(towards.x * sin * side + towards.z * cos);
    const free = clearance(view, x, z, own.dodgeDistance);
    if (free <= most || carriesOff(view, x, z, own.dodgeDistance)) continue;
    most = free;
    out.x = x;
    out.z = z;
    if (free >= 1) break;
  }
  return most >= 0;
}

function tryTurns(
  view: View,
  turns: typeof TURNS,
  side: number,
  x: number,
  z: number,
  length: number,
  goal: Readonly<Way> | null,
  out: Way,
): boolean {
  for (const { cos, sin } of turns) {
    const turnedX = x * cos - z * sin * side;
    const turnedZ = x * sin * side + z * cos;
    // A body in the way is found far sooner than a wall, so it is asked first.
    if (pastBodies(view, turnedX, turnedZ, length, 1, hit, goal) < 1) continue;
    if (clearance(view, turnedX, turnedZ, length, goal) < 1) continue;
    out.x = turnedX;
    out.z = turnedZ;
    return true;
  }
  return false;
}

/**
 * Writes into `out` the free way nearest to the unit vector `x`, `z`, for a walk of up to `length`
 * metres. It keeps to the side it has begun to go round, so that it does not turn back and forth
 * before a wall. Returns whether the straight way was free. With `arrives`, a place lies at the end
 * of the walk, and a body that stands on it is not walked round. With no `back` it does not turn
 * back on its way: it leans on what is before it.
 */
export function steer(
  view: View,
  mind: Mind,
  x: number,
  z: number,
  length: number,
  out: Way,
  arrives = true,
  back = true,
): boolean {
  const ahead = Math.min(length, AHEAD);
  end.x = x * length;
  end.z = z * length;
  const goal = arrives ? end : null;
  out.x = x;
  out.z = z;
  if (clearance(view, x, z, ahead, goal) >= 1) {
    mind.veer = 0;
    return true;
  }
  if (mind.veer === 0) {
    // The side to which the surface itself sends it.
    mind.veer = x * hit.normalZ - z * hit.normalX >= 0 ? 1 : -1;
  }
  if (tryTurns(view, TURNS, mind.veer, x, z, ahead, goal, out)) return false;
  mind.veer = -mind.veer;
  if (tryTurns(view, TURNS, mind.veer, x, z, ahead, goal, out)) return false;
  if (back && tryTurns(view, BACK, mind.veer, x, z, ahead, goal, out)) return false;
  // Nowhere to go: it leans on the wall, and the slide does what it can.
  return false;
}
