// How a brain finds its way without a path: straight at where it wants to go, and round what is in
// the way: the walls and the edges, which it asks the world (`floor.ts`), the fires, and the bodies
// that it knows of. And the ways of its dodge and of its leap: it never goes over an edge, nor leaps
// into a fire. And the way out of the distance that it keeps from a fire.
import { cosDegrees, sinDegrees } from '../angles';
import type { Fire } from '../fires';
import { CLEARANCE, type Point, type SweepHit } from '../world-query';
import {
  apartSquared,
  besideOf,
  burnsAt,
  burnsKept,
  entersFelt,
  fireBy,
  firstKept,
  inFlames,
  isAmongFires,
  isOpenOff,
  isOpenTo,
  isFireWithin,
  isWithin,
  nearsFlame,
  pyreBars,
  recallsAny,
  roomOf,
  toRim,
  untilKept,
  untilWay,
  wayFromFires,
} from './felt';
import { createWalked, floorWalk } from './floor';
import type { Mind } from './mind';
import { pastBodies } from './others';
import { carriesOff, throwEnd } from './throw';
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
/** The turns off the straight way out of the flames: every 10 degrees to straight back, on both sides. */
const OUT = Array.from({ length: 19 }, (_, count) => ({
  cos: cosDegrees(count * 10),
  sin: sinDegrees(count * 10),
}));
const SIDES = [1, -1] as const;
/** The turns off the way out of what it keeps off that it tries: straight, and 60 degrees aside. */
const SHIES = [0, 60].map((angle) => ({ cos: cosDegrees(angle), sin: sinDegrees(angle) }));
/** A way that meets a fire head on, off by less than this in metres, goes by it on the side of +1. */
const HEAD_ON = 1e-9;
/**
 * How `Mind.veer` marks a side that was taken at a fire: this many times the side. One taken at a wall
 * or a body is 1 or -1, and says nothing of how to pass a fire.
 */
const AT_FIRE = 2;
/** How near to a fire it walks up, on the way to a place that it keeps out of, in metres. */
export const NEAR_FIRE = 0.4;
/** How far past the room of a fire it keeps to the side that it has taken, in metres. */
const KEEPS_SIDE = 0.25;
/**
 * The ways along x and along z, as every wall and every side of a box runs: between two of those a
 * way may be open that is too narrow for any turn to meet.
 */
const ALONG = [
  { x: 1, z: 0 },
  { x: -1, z: 0 },
  { x: 0, z: 1 },
  { x: 0, z: -1 },
] as const;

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
const aside: Way = { x: 0, z: 0 };
const landing = { x: 0, y: 0, z: 0 };
const abreast = { x: 0, y: 0, z: 0 };
const opposite = { x: 0, y: 0, z: 0 };
const place = { x: 0, y: 0, z: 0 };
const shape = { radius: 0, height: 0 };
const NOT_MET: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
const walked = createWalked();

/** Writes into `walked` how far its body gets along its floor. */
function walk({ own, world }: View, x: number, z: number, length: number): void {
  floorWalk(world, own.radius, own.height, own.position, x, z, length, walked);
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
  const { own } = view;
  to.x = own.position.x + x * length;
  to.y = own.position.y;
  to.z = own.position.z + z * length;
  walk(view, x, z, length);
  const walls = walked.fraction;
  const fire = untilWay(view, own.position, to, flame);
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
 * Whether the leap of a skill along x, z would end in a fall or on a rim, though it first creeps on
 * that way for so many ticks of its windup (decision 32 of docs/milestones/m4.md).
 */
export const leapCarriesOff = (
  view: View,
  x: number,
  z: number,
  { leap, active, creep }: Move,
  creeps: number,
): boolean => leap > 0 && carriesOff(view, x, z, leap, active, creep, creeps);

/** The same of the leap towards its enemy. */
export const leapsOff = (view: View, move: Move, creeps: number): boolean =>
  leapCarriesOff(view, view.towards.x, view.towards.z, move, creeps);

/**
 * Whether the leap of a skill along x, z would end in a fire or cross one, though it first creeps on
 * that way for so many ticks of its windup. With no fire within what it could cover, the movement is
 * not asked.
 */
export function leapBurns(
  view: View,
  x: number,
  z: number,
  { leap, active, creep }: Move,
  creeps: number,
): boolean {
  if (leap === 0 || !isFireWithin(view, leap + creep * creeps)) return false;
  throwEnd(view, x, z, leap, active, creep, creeps, landing);
  return burnsAt(view, landing) || untilWay(view, view.own.position, landing, flame) < 1;
}

/** The same of the leap towards its enemy. */
export const leapsIntoFire = (view: View, move: Move, creeps: number): boolean =>
  leapBurns(view, view.towards.x, view.towards.z, move, creeps);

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
    if (free <= most || carriesOff(view, x, z, own.dodgeDistance, own.dodgeTicks)) continue;
    most = free;
    out.x = x;
    out.z = z;
    if (free >= 1) break;
  }
  return most >= 0;
}

/**
 * Whether it can go along a unit vector until the fire in which it stands burns it no more. That
 * fire does not bar its own way out. With `clear`, the way also ends in the flames of no fire that it
 * remembers: out of one fire and into the next it would go to and fro between the two.
 */
function leadsOut(view: View, x: number, z: number, clear: boolean): boolean {
  const length = toRim(view, x, z);
  if (pastBodies(view, x, z, length, 1, hit, null) < 1) return false;
  walk(view, x, z, length);
  if (walked.fraction < 1 || pyreBars(view, x, z, length)) return false;
  if (!clear) return true;
  const { position } = view.own;
  // A hair past the rim, on which rounding could put the end on either side.
  to.x = position.x + x * (length + CLEARANCE);
  to.y = position.y;
  to.z = position.z + z * (length + CLEARANCE);
  // The flames alone: where it keeps farther off, every way out ends too near to its own fire.
  return !inFlames(view, to);
}

/**
 * Writes into `out` the first of the turns off `x`, `z` that leads out of the flames, and of two that
 * turn as far the one on the side to which it looks. Returns how much it turns, as a cosine, or -2
 * when none does.
 */
function turnedOut(view: View, x: number, z: number, out: Way, clear: boolean): number {
  const { facing } = view.own;
  const looks = x * facing.z - z * facing.x >= 0 ? 1 : -1;
  for (const { cos, sin } of OUT) {
    for (const side of SIDES) {
      const turnedX = x * cos - z * sin * side * looks;
      const turnedZ = x * sin * side * looks + z * cos;
      if (!leadsOut(view, turnedX, turnedZ, clear)) continue;
      out.x = turnedX;
      out.z = turnedZ;
      return cos;
    }
  }
  return -2;
}

/** `wayOut`, of the ways that end in the flames of no fire that it remembers where `clear` says so. */
function wayOutBy(view: View, x: number, z: number, out: Way, clear: boolean): boolean {
  const { own } = view;
  let least = turnedOut(view, x, z, out, clear);
  let looks = -2;
  for (const way of ALONG) {
    const turn = way.x * x + way.z * z;
    const ahead = way.x * own.facing.x + way.z * own.facing.z;
    if (turn < least || (turn === least && ahead <= looks)) continue;
    if (!leadsOut(view, way.x, way.z, clear)) continue;
    least = turn;
    looks = ahead;
    out.x = way.x;
    out.z = way.z;
  }
  return least > -2;
}

/**
 * Writes into `out` the way out of the flames in which it stands: of the turns off the unit vector
 * `x`, `z`, straight away from the flame, and the ways along x and z, the one that turns least and
 * leads out. It keeps to the side to which it looks, and it takes a way that ends in the flames of no
 * fire that it remembers where one does. Returns false when no way leads out.
 */
export function wayOut(view: View, x: number, z: number, out: Way): boolean {
  // Past the rim already there is nothing to leave, and a walk has no length of less than nothing.
  if (toRim(view, x, z) <= 0) return false;
  return wayOutBy(view, x, z, out, true) || wayOutBy(view, x, z, out, false);
}

/** Whether it has room to run along a unit vector out of what it keeps off. */
function hasRoomOff(view: View, x: number, z: number): boolean {
  const { position } = view.own;
  // Its foe is a body too: through him there is no way out.
  if (pastBodies(view, x, z, AHEAD, 1, hit, null, null) < 1) return false;
  walk(view, x, z, AHEAD);
  if (walked.fraction < 1) return false;
  to.x = position.x + x * AHEAD;
  to.y = position.y;
  to.z = position.z + z * AHEAD;
  return isOpenOff(view, position, to);
}

/**
 * Writes into `out` the way out of the distance that it keeps from the fires in which it stands too
 * deep (`wayFromFires`): straight out, or else 60 degrees aside, first to the side to which it looks.
 * Returns false where it stands in none so deep, and where it is hemmed in.
 */
export function wayOff(view: View, out: Way): boolean {
  if (!wayFromFires(view, aside)) return false;
  const { facing } = view.own;
  const { x, z } = aside;
  const looks = x * facing.z - z * facing.x >= 0 ? 1 : -1;
  for (const { cos, sin } of SHIES) {
    for (const side of SIDES) {
      const turnedX = x * cos - z * sin * side * looks;
      const turnedZ = x * sin * side * looks + z * cos;
      if (nearsFlame(view, turnedX, turnedZ) || !hasRoomOff(view, turnedX, turnedZ)) continue;
      out.x = turnedX;
      out.z = turnedZ;
      return true;
    }
  }
  return false;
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

/** The side that it has begun to go round a fire, or 0. */
const takenAtFire = (veer: number): number => (Math.abs(veer) === AT_FIRE ? veer / AT_FIRE : 0);

/** Whether its body has room at the place. */
function hasRoom(view: View, at: Point): boolean {
  const { own, world } = view;
  shape.radius = own.radius + CLEARANCE;
  shape.height = own.height;
  return !world.sweep(shape, at, at, NOT_MET);
}

/**
 * The side of a fire on which a place on its way lies, as it goes on to what comes after it, where it
 * has room abreast of the fire there; else 0.
 */
function sideOfPlace(view: View, fire: Fire, point: Point, after: Point): number {
  const { position } = view.own;
  const x = after.x - position.x;
  const z = after.z - position.z;
  const far = Math.sqrt(x * x + z * z);
  if (far === 0) return 0;
  const side = (point.z - fire.z) * x - (point.x - fire.x) * z >= 0 ? 1 : -1;
  besideOf(view, fire, (-z * side) / far, (x * side) / far, abreast);
  return hasRoom(view, abreast) ? side : 0;
}

/**
 * Whether a place on its way is one that it cannot pass by: in a fire, in among those of one lot, or
 * to a side of a fire on which, on the way to what comes after the place, there is no room abreast.
 */
export function isShutBy(view: View, point: Point, after: Point): boolean {
  if (burnsKept(view, point) || isAmongFires(view, point)) return true;
  const fire = fireBy(view, point);
  if (!fire) return false;
  const { position } = view.own;
  if (after.x === position.x && after.z === position.z) return false;
  return sideOfPlace(view, fire, point, after) === 0;
}

/**
 * The side by which it goes round a fire in which a corner of its way lies, one with more of that way
 * after it: the side of the corner, where there is room abreast and the way goes on from it. 0 for any
 * other place, where it is going, and with no such room.
 */
function sideOfCorner(view: View, mind: Mind, at: Pick<Point, 'x' | 'z'>): number {
  const { next, count, points } = mind.route;
  const point = points[next];
  const after = points[next + 1];
  if (!point || !after || next + 1 >= count) return 0;
  if (Math.abs(point.x - at.x) > CLEARANCE || Math.abs(point.z - at.z) > CLEARANCE) return 0;
  const fire = fireBy(view, point, 0);
  const side = fire ? sideOfPlace(view, fire, point, after) : 0;
  // And on from there: one point beside a fire by the end of a wall is no way past.
  return side !== 0 && isOpenTo(view, abreast) && isOpenTo(view, after, abreast) ? side : 0;
}

/** Whether a corner of its way that lies in a fire leads on past it (`sideOfCorner`). */
export const leadsPast = (view: View, mind: Mind, at: Pick<Point, 'x' | 'z'>): boolean =>
  sideOfCorner(view, mind, at) !== 0;

/** How far off the way along x, z a place lies, to the side of +1. */
const lateral = ({ own: { position } }: View, at: Point, x: number, z: number): number =>
  (at.z - position.z) * x - (at.x - position.x) * z;

/**
 * The side that is less of a way round the lot that `sideRound` has looked at. Head on, and off by
 * next to nothing, that of +1.
 */
const shorterSide = (view: View, x: number, z: number): number =>
  lateral(view, abreast, x, z) + lateral(view, opposite, x, z) <= HEAD_ON ? 1 : -1;

/** Whether there is room at a place abreast of a fire, and no wall on the straight way there. */
const isWayAbreast = (view: View, at: Point): boolean => hasRoom(view, at) && isOpenTo(view, at);

/**
 * The side on which the way along x, z goes by a fire and all that stands with it: the one that it has
 * begun to go round, or else the one that is less of a way round, unless only the other has room. 0
 * where neither has.
 */
function sideRound(view: View, fire: Fire, x: number, z: number, veer: number): number {
  besideOf(view, fire, -z, x, abreast);
  besideOf(view, fire, z, -x, opposite);
  const side = veer === 0 ? shorterSide(view, x, z) : veer;
  if (isWayAbreast(view, side > 0 ? abreast : opposite)) return side;
  return isWayAbreast(view, side > 0 ? opposite : abreast) ? -side : 0;
}

/** The fire of its memory that stands in the straight way along a unit vector, as far as `length`. */
function inWay(view: View, x: number, z: number, length: number): Fire | null {
  const { position } = view.own;
  to.x = position.x + x * length;
  to.y = position.y;
  to.z = position.z + z * length;
  return firstKept(view, position, to);
}

/** Whether a remembered fire stands in the straight way along a unit vector. */
export const isFireAhead = (view: View, x: number, z: number, length: number): boolean =>
  recallsAny(view) && inWay(view, x, z, length) !== null;

/** Whether a fire is the first thing in the way: no wall and no body stands before it. */
function isFirst(view: View, x: number, z: number, length: number): boolean {
  const { position } = view.own;
  walk(view, x, z, length);
  const walls = walked.fraction;
  to.x = position.x + x * length;
  to.y = position.y;
  to.z = position.z + z * length;
  const fire = untilWay(view, position, to, flame);
  return fire < 1 && fire <= pastBodies(view, x, z, length, walls, hit, null);
}

/**
 * Writes into `out` the first turn forward off a way with a fire of its memory in it, on one side, and
 * returns whether there is a free one.
 */
function roundFire(
  view: View,
  fire: Fire,
  side: number,
  x: number,
  z: number,
  length: number,
  goal: Readonly<Way> | null,
  out: Way,
): boolean {
  if (tryTurns(view, TURNS, side, x, z, length, goal, out)) return true;
  // Along the rim itself: the turns are far apart, and a wall may leave room between two of them.
  const { position } = view.own;
  const dx = fire.x - position.x;
  const dz = fire.z - position.z;
  const far = Math.sqrt(dx * dx + dz * dz);
  if (far === 0) return false;
  const sin = Math.min(1, (roomOf(view, fire) + CLEARANCE) / far);
  const cos = Math.sqrt(1 - sin * sin);
  const rimX = (dx * cos - dz * sin * side) / far;
  const rimZ = (dx * sin * side + dz * cos) / far;
  // No further off the way than the widest turn.
  if (x * rimX + z * rimZ < (TURNS.at(-1)?.cos ?? 0)) return false;
  // As far as the point at which it touches the rim and a body past it: what lies beyond is the
  // next tick's business.
  const short = Math.min(length, far * cos + view.own.radius);
  if (pastBodies(view, rimX, rimZ, short, 1, hit, goal) < 1) return false;
  if (clearance(view, rimX, rimZ, short, goal) < 1) return false;
  out.x = rimX;
  out.z = rimZ;
  return true;
}

/**
 * Writes into `out` a turn round a fire and returns the side of it, or 0 with none free: on the side
 * that `sideRound` gave, and before it has taken one (`veer` 0) on the other if only that has one.
 * Having taken one it does not change, and so does not go from one to the other and back.
 */
function turnRound(
  view: View,
  fire: Fire,
  side: number,
  veer: number,
  x: number,
  z: number,
  length: number,
  goal: Readonly<Way> | null,
  out: Way,
): number {
  if (roundFire(view, fire, side, x, z, length, goal, out)) return side;
  if (veer !== 0 || !hasRoom(view, side > 0 ? opposite : abreast)) return 0;
  return roundFire(view, fire, -side, x, z, length, goal, out) ? -side : 0;
}

/** Whether the way to a place leads up to a fire in which the place lies, and it is there. */
export function isUpToFire(view: View, at: Readonly<Way>): boolean {
  const { position } = view.own;
  place.x = at.x;
  place.y = position.y;
  place.z = at.z;
  if (!burnsKept(view, place)) return false;
  const far = Math.sqrt(apartSquared(at, position));
  return far * untilKept(view, position, place, flame) <= NEAR_FIRE;
}

/**
 * Whether a fire that it remembers holds it from its enemy: one stands in the straight way along x, z,
 * which leads to him or to the next turn of the way to him, `distance` off, as far as a walk looks,
 * and either he stands in such a fire and it has come up to it, or he does not and there is no room to
 * pass it on either side, or it is the first thing in the way and no turn round it is free. `veer` is
 * that of its mind.
 */
export function firesHold(
  view: View,
  veer: number,
  x: number,
  z: number,
  distance: number,
): boolean {
  if (!recallsAny(view)) return false;
  const { known } = view;
  const ahead = Math.min(distance, AHEAD);
  const fire = inWay(view, x, z, ahead);
  if (!fire) return false;
  const taken = takenAtFire(veer);
  // He stands in the fire that is in the way. From its edge a blade may reach him, so it first comes up
  // to it. One who stands in another is walked for round this one.
  if (isWithin(view, fire, known.place)) return isUpToFire(view, known.place);
  const side = sideRound(view, fire, x, z, taken);
  if (side === 0) return true;
  end.x = x * distance;
  end.z = z * distance;
  return (
    isFirst(view, x, z, ahead) && turnRound(view, fire, side, taken, x, z, ahead, end, aside) === 0
  );
}

/**
 * Whether the straight way along a unit vector is free for a walk of up to `length` metres, as far
 * ahead as a walk looks. Where it is not, `steer` turns off it.
 */
export const isFreeAhead = (
  view: View,
  x: number,
  z: number,
  length: number,
  goal: Readonly<Way> | null = null,
): boolean => clearance(view, x, z, Math.min(length, AHEAD), goal) >= 1;

/**
 * `steer` where a fire of its memory stands in the straight way: returns whether that fire decides,
 * and then `out` is the way, or 0, 0 to stand. It neither leans on such a fire nor turns back from it,
 * and having taken a side it keeps to it while that has room: before one that bars its only way it
 * would pace for as long as that burns. A walk that ends in the fire goes straight up to it. One for a
 * corner of its way that lies in it goes round by the side of the corner, where the way leads on.
 */
function steersByFire(
  view: View,
  mind: Mind,
  x: number,
  z: number,
  length: number,
  goal: Readonly<Way> | null,
  out: Way,
): boolean {
  const fire = inWay(view, x, z, length);
  if (!fire) return false;
  if (goal) {
    place.x = view.own.position.x + goal.x;
    place.y = view.own.position.y;
    place.z = view.own.position.z + goal.z;
    const corner = isWithin(view, fire, place) ? sideOfCorner(view, mind, place) : 0;
    if (corner !== 0) {
      // The way leads on by that side, so it goes round by it and no other.
      if (!isFirst(view, x, z, length)) return false;
      besideOf(view, fire, -z, x, abreast);
      besideOf(view, fire, z, -x, opposite);
      // Not back again where it has just gone by the other side: it would go to and fro.
      const back = takenAtFire(mind.veer) === -corner;
      if (!back && turnRound(view, fire, corner, corner, x, z, length, goal, out) !== 0) {
        mind.veer = corner * AT_FIRE;
      } else {
        out.x = 0;
        out.z = 0;
      }
      return true;
    }
    if (isWithin(view, fire, place)) {
      if (!isFirst(view, x, z, length)) return false;
      if (isUpToFire(view, place)) {
        out.x = 0;
        out.z = 0;
      }
      return true;
    }
  }
  // With no room on either side it stands, though a wall stands nearer than the fire: a jamb.
  const had = takenAtFire(mind.veer);
  const side = sideRound(view, fire, x, z, had);
  if (side !== 0 && !isFirst(view, x, z, length)) return false;
  if (side !== 0) {
    const taken = turnRound(view, fire, side, had, x, z, length, goal, out);
    if (taken !== 0) {
      mind.veer = taken * AT_FIRE;
      return true;
    }
  }
  out.x = 0;
  out.z = 0;
  return true;
}

/**
 * Writes into `out` the free way nearest to the unit vector `x`, `z`, for a walk of up to `length`
 * metres. It keeps to the side it has begun to go round, so that it does not turn back and forth
 * before a wall. Returns whether the straight way was free. With `arrives`, a place lies at the end
 * of the walk, and a body that stands on it is not walked round. With no `back` it does not turn
 * back on its way: it leans on what is before it. Before a fire that it remembers it goes round by
 * one side (`sideRound`), and with no way free there it stands.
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
  if (isFreeAhead(view, x, z, length, goal)) {
    // By a fire it keeps to its side: free for a tick at the rim, it would choose again and again.
    if (!fireBy(view, view.own.position, KEEPS_SIDE)) mind.veer = 0;
    return true;
  }
  if (steersByFire(view, mind, x, z, ahead, goal, out)) return false;
  if (mind.veer === 0) {
    // The side to which the surface itself sends it.
    mind.veer = x * hit.normalZ - z * hit.normalX >= 0 ? 1 : -1;
  }
  // A side taken at a fire stays marked as one, also as a wall turns it: at the fire it keeps to it.
  const side = Math.sign(mind.veer);
  if (tryTurns(view, TURNS, side, x, z, ahead, goal, out)) return false;
  mind.veer = -mind.veer;
  if (tryTurns(view, TURNS, -side, x, z, ahead, goal, out)) return false;
  if (back && tryTurns(view, BACK, -side, x, z, ahead, goal, out)) return false;
  // Nowhere to go: it leans on the wall, and the slide does what it can. But it never leans on into
  // the fire that it remembers: before that it stands.
  if (entersFelt(view, x, z, view.own.radius)) {
    out.x = 0;
    out.z = 0;
  }
  return false;
}
