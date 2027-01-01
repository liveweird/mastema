// The fires that a brain keeps out of in its steering, as out of a pyre, though no route knows of them:
// the one that it last felt, once it has had its reaction to it, for as long as the longest thing of
// the run burns, and every thing that stands by a fire that it has seen. Every question of a brain
// about fires goes through here. One that fears fire keeps farther from those that it has seen than
// they burn it. docs/design/ai.md says the same in words.
import { unitOf } from '../angles';
import { type Fire, reachesHeight, reachOf, roundOf } from '../fires';
import { burnsOn, MARGIN, untilFire } from '../paths/grid';
import { secondsToTicks } from '../time';
import { withinStep } from '../footing';
import { AT_A_DOOR, CLEARANCE, type Point, type SweepHit } from '../world-query';
import type { Kindling, View } from './view';

// Scratch, made once so that a tick allocates nothing.
const body = { radius: 0, height: 0 };
const to = { x: 0, y: 0, z: 0 };
const found: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
const single: Fire[] = [];
/** A gap between two fires that it does not try to pass: its turns are too wide to hit it, in metres. */
const SLIT = 0.5;
/** No thing that burns reaches further than this from its flame along x or z, in metres. */
const HALF_THING = 0.4;
/** Further from its flame than any corner of a thing's own box, in metres. */
const OWN_BOX = 0.6;
/** How far inside what it keeps off one stands before it runs out of it, in metres. */
const BAND = 0.3;
/** A step that nears a flame by less than this of its length goes along it. */
const TANGENT = 1e-9;
const cluster: Fire[] = [];
const opened: boolean[] = [];
const off = { x: 0, z: 0 };
const flameAt = { x: 0, y: 0, z: 0 };
const shape = { radius: 0, height: 0 };
const sight: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
/** One fire by its flames alone, without what its brain keeps off. */
const bare = { x: 0, y: 0, z: 0, radius: 0, edge: 0 };
const flames: readonly Fire[] = [bare];

const bareOf = ({ x, y, z, radius, edge }: Fire): readonly Fire[] => {
  bare.x = x;
  bare.y = y;
  bare.z = z;
  bare.radius = radius;
  bare.edge = edge;
  return flames;
};

/** Adds the one that it felt: round its flame as far as that burns this body. */
function gatherFelt({ own, lore, personality, tick, fires }: View): void {
  const { first, felt, from, reach } = own.flames;
  // No reach is left of the fire of a door once it knows that one to burn no more (`senses/fires.ts`).
  if (felt < 0 || reach <= 0 || tick - felt > lore.burnsFor) return;
  if (tick - first < secondsToTicks(personality.reaction)) return;
  fires.felt.x = from.x;
  fires.felt.y = from.y;
  fires.felt.z = from.z;
  fires.felt.radius = reach;
  fires.list.push(fires.felt);
}

/** Whether two flames are as near each other as those of one pile: within `share` and `rise`. */
function isOfOnePile({ lore }: View, a: Point, b: Point, share = lore.share): boolean {
  return Math.abs(a.y - b.y) <= lore.rise && apartSquared(a, b) <= share * share;
}

/** Whether a place at which it has seen a fire is the flame of a door: the light of that door alone. */
function isAtADoor(view: View, place: Point): boolean {
  for (const thing of view.kindling) {
    if (thing.door && isOfOnePile(view, thing, place, AT_A_DOOR)) return true;
  }
  return false;
}

/**
 * Whether a thing stands by one of the fires that it has seen. A door has a light of its own: only one
 * seen at the door itself says that it burns, never that of a pile near it, and that one says nothing
 * of what stands near the door.
 */
function isBySeen(view: View, thing: Kindling): boolean {
  const { seen, lore } = view;
  if (thing.there === false) return false;
  const share = thing.door ? AT_A_DOOR : lore.share;
  for (let at = 0; at < seen.count; at += 1) {
    const place = seen.places[at];
    if (!place || !isOfOnePile(view, thing, place, share)) continue;
    if (thing.door || !isAtADoor(view, place)) return true;
  }
  return false;
}

/**
 * Drops the fires that a wall hides from its body, which bar nothing here. One of a pile with a fire
 * that it has before it stays, for there one thing hides another. Not one of its lot: circles of 3 m
 * touch through many a wall.
 */
function dropHidden(view: View, list: Fire[]): void {
  let hidden = 0;
  // Loops, for a tick allocates nothing.
  for (let at = 0; at < list.length; at += 1) {
    const fire = list[at];
    opened[at] = fire !== undefined && !isBehindWall(view, fire);
    if (!opened[at]) hidden += 1;
  }
  if (hidden === 0) return;
  let kept = 0;
  for (let at = 0; at < list.length; at += 1) {
    const fire = list[at];
    if (!fire) continue;
    let open = opened[at] === true;
    for (let other = 0; !open && other < list.length; other += 1) {
      const by = list[other];
      open = opened[other] === true && by !== undefined && isOfOnePile(view, fire, by);
    }
    if (!open) continue;
    // Never ahead of `at`, so what `opened` says of the places after it still holds.
    list[kept] = fire;
    opened[kept] = opened[at] === true;
    kept += 1;
  }
  list.length = kept;
}

/**
 * The fires that it keeps out of beyond the pyres: the one that it felt, and each thing by one that it
 * has seen, the whole pile, whether or not that thing burns, but a pool of oil only while it does, and
 * none behind a wall from its body.
 * Gathered once a tick.
 */
function recalls(view: View): readonly Fire[] {
  const { fires, tick, kindling, seen } = view;
  if (fires.tick === tick) return fires.list;
  fires.tick = tick;
  fires.list.length = 0;
  gatherFelt(view);
  if (seen.count > 0) {
    for (const thing of kindling) if (isBySeen(view, thing)) fires.list.push(thing);
  }
  dropHidden(view, fires.list);
  return fires.list;
}

/**
 * The fire that the door with its handle there is, as far as it knows, seen or felt, or `null`: a fire
 * near it is none of the door's.
 */
export function doorFire(view: View, handle: Point): Fire | null {
  let found: Fire | null = null;
  for (const fire of recalls(view)) {
    if (apartSquared(fire, handle) > AT_A_DOOR * AT_A_DOOR) continue;
    if (Math.abs(fire.y - handle.y) > view.lore.rise) continue;
    // One that it felt and sees stands there twice: it waits where it keeps off what it sees.
    if (!found || roomOf(view, fire) > roomOf(view, found)) found = fire;
  }
  return found;
}

/** Whether it has come as near to the fire of a door as it keeps from it. */
export function isUpToDoor(view: View, fire: Fire): boolean {
  const room = roomOf(view, fire) + CLEARANCE;
  return apartSquared(view.own.position, fire) <= room * room;
}

/** How far it can go, whichever way, before it is up to the fire of a door, in metres. */
export const leftToDoor = (view: View, fire: Fire): number =>
  Math.sqrt(apartSquared(view.own.position, fire)) - roomOf(view, fire);

/** Whether it keeps out of any fire beyond the pyres. */
export const recallsAny = (view: View): boolean => recalls(view).length > 0;

/** Whether a step of this length along a unit vector takes it into a fire that it remembers. */
export function entersFelt(view: View, x: number, z: number, length: number): boolean {
  const fires = recalls(view);
  const { position } = view.own;
  to.x = position.x + x * length;
  to.y = position.y;
  to.z = position.z + z * length;
  return untilFire(fires, position, to, found, position.y, view.own) < 1;
}

/**
 * How far it has to go along a unit vector to be out of the fire in which it stands, the margin of a
 * way included, in metres.
 */
export function toRim({ own }: View, x: number, z: number): number {
  const { from, reach } = own.flames;
  const dx = own.position.x - from.x;
  const dz = own.position.z - from.z;
  const along = dx * x + dz * z;
  const rim = reach + MARGIN;
  return Math.sqrt(Math.max(0, along * along + rim * rim - dx * dx - dz * dz)) - along;
}

// For the way out of the flames, the next two are of the pyres alone: a fire that it remembers does
// not bar a way out, and only where that way ends counts (`steer.ts`).

/** Whether it stands in a pyre. */
export function isInPyre({ own, paths }: View): boolean {
  return paths?.burnsAt(own.position, own.radius) === true;
}

/**
 * Whether a pyre bars its way over `length` along a unit vector. A pyre in which it stands closes
 * ways that lead out of it, those along its rim, so there only the end of the way is asked about.
 */
export function pyreBars(view: View, x: number, z: number, length: number): boolean {
  const { own, paths } = view;
  const inPyre = isInPyre(view);
  const far = inPyre ? length + CLEARANCE : length;
  to.x = own.position.x + x * far;
  to.y = own.position.y;
  to.z = own.position.z + z * far;
  if (inPyre) return paths?.burnsAt(to, own.radius) === true;
  return (paths?.untilFire(own.position, to, found, own.radius) ?? 1) < 1;
}

/**
 * The fire of those that it remembers that the straight way between the two places comes to first, or
 * `null`: a pyre is none of them.
 */
export function firstKept(view: View, from: Point, to: Point): Fire | null {
  let first = 1;
  let kept: Fire | null = null;
  // Each on its own, by the one rule of how far a way is free.
  for (const fire of recalls(view)) {
    single[0] = fire;
    const free = untilFire(single, from, to, found, Math.min(from.y, to.y), view.own);
    if (free >= first) continue;
    first = free;
    kept = fire;
  }
  return kept;
}

/** How far from its flame this body keeps, as its middle goes. */
export const roomOf = (view: View, fire: Fire): number => roundOf(fire, view.own.radius) + MARGIN;

/** How far apart two places are as seen from above, squared. */
export const apartSquared = (a: Pick<Point, 'x' | 'z'>, b: Pick<Point, 'x' | 'z'>): number =>
  (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z);

/**
 * Writes into `out` the place at which it would stand abreast of a fire, to the side of the unit vector
 * `x`, `z`: beside the outermost, that way, of that fire and all that it remembers and cannot pass
 * between.
 */
export function besideOf(
  view: View,
  fire: Fire,
  x: number,
  z: number,
  out: { x: number; y: number; z: number },
): void {
  const { position, height } = view.own;
  cluster.length = 0;
  cluster.push(fire);
  let at = fire;
  let farthest = roomOf(view, fire);
  // The list grows as it is walked: what touches what touches the first is of the same lot.
  for (let index = 0; index < cluster.length; index += 1) {
    const member = cluster[index] ?? fire;
    for (const other of recalls(view)) {
      if (cluster.includes(other) || !isOneLot(view, member, other)) continue;
      if (!reachesHeight(other.y, other.radius, position.y, height)) continue;
      cluster.push(other);
      const aside = (other.x - fire.x) * x + (other.z - fire.z) * z + roomOf(view, other);
      if (aside <= farthest) continue;
      farthest = aside;
      at = other;
    }
  }
  const far = roomOf(view, at) + CLEARANCE;
  out.x = at.x + x * far;
  out.y = position.y;
  out.z = at.z + z * far;
}

/** How far past the room of a fire the corners lie of a way round the thing that burns, in metres. */
const CORNERS = 0.5;

/**
 * The fire that it keeps out of within `more` of whose room a place lies, or `null`: by default the
 * one that a way past it would turn about.
 */
export function fireBy(view: View, place: Point, more = CORNERS): Fire | null {
  if (!recallsAny(view)) return null;
  for (const fire of recalls(view)) {
    if (isNear(view, fire, place, more)) return fire;
  }
  return null;
}

/** Whether it does not try to pass between the two: one lot, which it goes round as one. */
const isOneLot = (view: View, a: Fire, b: Fire): boolean => {
  const touch = roomOf(view, a) + roomOf(view, b) + SLIT;
  return apartSquared(a, b) < touch * touch;
};

/** Whether a place lies within `more` of the room of the fire. */
const isNear = (view: View, fire: Fire, place: Point, more: number): boolean => {
  const far = roomOf(view, fire) + more;
  return apartSquared(fire, place) < far * far;
};

/** Whether a place on its way lies in among the fires of one lot, by two of them at once. */
export function isAmongFires(view: View, place: Point): boolean {
  if (!recallsAny(view)) return false;
  const fires = recalls(view);
  for (let index = 0; index < fires.length; index += 1) {
    const fire = fires[index];
    if (!fire || !isNear(view, fire, place, CORNERS)) continue;
    for (let after = index + 1; after < fires.length; after += 1) {
      const other = fires[after];
      if (other && isNear(view, other, place, CORNERS) && isOneLot(view, fire, other)) return true;
    }
  }
  return false;
}

/**
 * Whether it walks straight to a place but for what burns: nothing stands between, or the first thing
 * that does is one that it keeps out of, which it goes round with its fire. What stands behind that
 * one is not looked at. `position` is where it would set out, by default where it stands.
 */
export function isOpenTo(view: View, place: Point, position: Point = view.own.position): boolean {
  const { own, world } = view;
  body.radius = own.radius;
  body.height = own.height;
  if (!world.sweep(body, position, place, found)) return true;
  const x = position.x + (place.x - position.x) * found.fraction;
  const z = position.z + (place.z - position.z) * found.fraction;
  const far = HALF_THING + own.radius + CLEARANCE;
  for (const fire of recalls(view)) {
    if (Math.abs(fire.x - x) > far || Math.abs(fire.z - z) > far) continue;
    // And its way leads into that fire, so that it goes round and not into a wall beside it.
    if (isInTheWay(view, fire, position, place)) return true;
  }
  return false;
}

/** Whether the straight way to a place comes into the fire. */
function isInTheWay(view: View, fire: Fire, position: Point, place: Point): boolean {
  single[0] = fire;
  return untilFire(single, position, place, found, Math.min(position.y, place.y), view.own) < 1;
}

/** Whether the place is in the fire, or so near that it does not walk there. */
export const isWithin = (view: View, fire: Fire, place: Point): boolean =>
  apartSquared(fire, place) < roomOf(view, fire) * roomOf(view, fire);

/**
 * Whether the place is the flame of a thing that it keeps out of and that stands on its own floor, or
 * within a step of it.
 */
export function isFlameOnItsFloor(view: View, place: Point): boolean {
  if (!recallsAny(view)) return false;
  for (const thing of view.kindling) {
    if (!isWithin(view, thing, place) || !isBySeen(view, thing)) continue;
    if (withinStep(view.own.position.y, thing.foot)) return true;
  }
  return false;
}

/** Whether any of these fires lies within so many metres of it. */
function isAnyWithin(view: View, fires: readonly Fire[], length: number): boolean {
  for (const fire of fires) {
    if (isNear(view, fire, view.own.position, length + CLEARANCE)) return true;
  }
  return false;
}

/** Whether any fire that it keeps out of, a pyre too, lies within so many metres of it. */
export const isFireWithin = (view: View, length: number): boolean =>
  isAnyWithin(view, view.lore.pyres, length) || isAnyWithin(view, recalls(view), length);

/**
 * `PathQuery.untilFire` for its own walk, of the fires that it remembers alone: those that it keeps
 * out of and that are no pyres.
 */
export function untilKept(view: View, from: Point, to: Point, hit: SweepHit): number {
  const fires = recalls(view);
  if (fires.length === 0) return 1;
  const { radius, height } = view.own;
  const feet = Math.min(from.y, to.y);
  body.radius = radius;
  body.height = Math.abs(from.y - to.y) + height;
  return untilFire(fires, from, to, hit, feet, body);
}

/** `PathQuery.untilFire` for its own walk, with the fires that it remembers among the fires. */
export function untilWay(view: View, from: Point, to: Point, hit: SweepHit): number {
  const free = view.paths?.untilFire(from, to, hit, view.own.radius) ?? 1;
  const before = untilKept(view, from, to, found);
  if (before >= free) return free;
  hit.normalX = found.normalX;
  hit.normalZ = found.normalZ;
  return before;
}

/** The height of the feet of one at a place: one in the air counts as on the floor below, as for the paths. */
function feetAt({ world }: View, place: Point): number {
  const under = world.ground(0, place);
  return under > -Infinity ? under : place.y;
}

/** `PathQuery.burnsAt`, of the fires that it remembers alone, each as far off as it keeps. */
export function burnsKept(view: View, place: Point): boolean {
  const fires = recalls(view);
  if (fires.length === 0) return false;
  return burnsOn(fires, place.x, place.z, place.x, place.z, feetAt(view, place), view.own);
}

/** Whether a place is in the flames of one of the fires that it remembers, however far it keeps off. */
export function inFlames(view: View, place: Point): boolean {
  const fires = recalls(view);
  if (fires.length === 0) return false;
  const { x, z } = place;
  const feet = feetAt(view, place);
  for (const fire of fires) {
    if (burnsOn(bareOf(fire), x, z, x, z, feet, view.own)) return true;
  }
  return false;
}

/** Whether it keeps farther from this fire than its flames burn it. */
export const shiesFrom = ({ own }: View, fire: Fire): boolean =>
  (fire.keeps ?? 0) > reachOf(fire, own.radius);

/** How far off the flame of a fire it is, seen from above. */
function offFlame({ position }: View['own'], { x, z }: Fire): number {
  const dx = position.x - x;
  const dz = position.z - z;
  return Math.sqrt(dx * dx + dz * dz);
}

const reaches = ({ position, height }: View['own'], { y, radius }: Fire): boolean =>
  reachesHeight(y, radius, position.y, height);

/**
 * Whether a wall stands between it and the flame of a fire: something thin does not get from where it
 * stands to as far from the flame as the thing's own box reaches.
 */
function isBehindWall({ own, world }: View, fire: Fire): boolean {
  const far = offFlame(own, fire);
  flameAt.x = fire.x;
  flameAt.y = own.position.y;
  flameAt.z = fire.z;
  shape.radius = CLEARANCE;
  shape.height = own.height;
  if (!world.sweep(shape, own.position, flameAt, sight)) return false;
  return sight.fraction * far < far - OWN_BOX;
}

/**
 * Writes into `out` the unit vector away from the flames of all that it stands nearer to than it keeps,
 * each counting alike, so that between two it goes out to the side. Returns whether one of them has it
 * deeper than `BAND`.
 */
export function wayFromFires(view: View, out: { x: number; z: number }): boolean {
  const { own } = view;
  const { position } = own;
  let sumX = 0;
  let sumZ = 0;
  let deep = false;
  for (const fire of recalls(view)) {
    if (!shiesFrom(view, fire) || !reaches(own, fire)) continue;
    const far = offFlame(own, fire);
    const keeps = roundOf(fire, own.radius);
    if (far >= keeps) continue;
    deep ||= far < keeps - BAND;
    if (!unitOf(position.x - fire.x, position.z - fire.z, off)) continue;
    sumX += off.x;
    sumZ += off.z;
  }
  if (!deep) return false;
  if (!unitOf(sumX, sumZ, out)) {
    out.x = own.facing.x;
    out.z = own.facing.z;
  }
  return true;
}

/**
 * Whether the straight way between the two places comes into none of the fires that it remembers: of
 * those that it stands too near to already, only into none of their flames.
 */
export function isOpenOff(view: View, from: Point, to: Point): boolean {
  const { own } = view;
  const feet = Math.min(from.y, to.y);
  for (const fire of recalls(view)) {
    single[0] = fire;
    const within = offFlame(own, fire) < roundOf(fire, own.radius);
    if (untilFire(within ? bareOf(fire) : single, from, to, found, feet, own) < 1) return false;
  }
  return (view.paths?.untilFire(from, to, found, own.radius) ?? 1) >= 1;
}

/**
 * Whether a step along a unit vector brings it nearer to a flame that it is too near already: one
 * that it keeps farther from than it stands.
 */
export function nearsFlame(view: View, x: number, z: number): boolean {
  const { own } = view;
  const { position } = own;
  for (const fire of recalls(view)) {
    if (!shiesFrom(view, fire) || !reaches(own, fire)) continue;
    if (offFlame(own, fire) >= roundOf(fire, own.radius)) continue;
    if (x * (position.x - fire.x) + z * (position.z - fire.z) < -TANGENT) return true;
  }
  return false;
}

/**
 * Whether one of the fires that it has seen is within so many metres of it, seen from above, walls or
 * not.
 */
export function isSeenWithin(view: View, metres: number): boolean {
  const { own, kindling, seen } = view;
  if (seen.count === 0) return false;
  for (const thing of kindling) {
    if (!isBySeen(view, thing) || !reaches(own, thing)) continue;
    if (offFlame(own, thing) <= metres) return true;
  }
  return false;
}

/** `PathQuery.burnsAt`, with the fires that it remembers among the fires. */
export const burnsAt = (view: View, place: Point): boolean =>
  view.paths?.burnsAt(place, view.own.radius) === true || burnsKept(view, place);
