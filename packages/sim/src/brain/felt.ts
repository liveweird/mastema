// The fires that a brain keeps out of in its steering, as out of a pyre, though no route knows of them:
// the one that it last felt, once it has had its reaction to it, for as long as the longest thing of
// the run burns, and every thing that stands by a fire that it has seen. Every question of a brain
// about fires goes through here. docs/design/ai.md says the same in words.
import type { Fire } from '../fires';
import { burnsOn, MARGIN, untilFire } from '../paths/grid';
import { secondsToTicks } from '../time';
import { CLEARANCE, type Point, type SweepHit } from '../world-query';
import type { View } from './view';

// Scratch, made once so that a tick allocates nothing.
const body = { radius: 0, height: 0 };
const to = { x: 0, y: 0, z: 0 };
const found: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
const single: Fire[] = [];

/** Adds the one that it felt: round its flame as far as that burns this body. */
function gatherFelt({ own, lore, personality, tick, fires }: View): void {
  const { first, felt, from, reach } = own.flames;
  if (felt < 0 || tick - felt > lore.burnsFor) return;
  if (tick - first < secondsToTicks(personality.reaction)) return;
  fires.felt.x = from.x;
  fires.felt.y = from.y;
  fires.felt.z = from.z;
  fires.felt.radius = reach;
  fires.list.push(fires.felt);
}

/** Whether a thing stands by one of the fires that it has seen. */
function isBySeen({ seen, lore }: View, thing: Fire): boolean {
  const { share, rise } = lore;
  for (let at = 0; at < seen.count; at += 1) {
    const place = seen.places[at];
    if (!place || Math.abs(thing.y - place.y) > rise) continue;
    const x = thing.x - place.x;
    const z = thing.z - place.z;
    if (x * x + z * z <= share * share) return true;
  }
  return false;
}

/**
 * The fires that it keeps out of beyond the pyres: the one that it felt, and each thing by one that it
 * has seen, the whole pile, whether or not that thing burns. Gathered once a tick.
 */
function recalls(view: View): readonly Fire[] {
  const { fires, tick, kindling, seen } = view;
  if (fires.tick === tick) return fires.list;
  fires.tick = tick;
  fires.list.length = 0;
  gatherFelt(view);
  if (seen.count === 0) return fires.list;
  for (const thing of kindling) if (isBySeen(view, thing)) fires.list.push(thing);
  return fires.list;
}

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

/** `PathQuery.burnsAt`, of the fires that it remembers alone. */
export function burnsKept(view: View, place: Point): boolean {
  const fires = recalls(view);
  if (fires.length === 0) return false;
  // A place in the air counts as the floor below it, as for the paths.
  const under = view.world.ground(0, place);
  const feet = under > -Infinity ? under : place.y;
  return burnsOn(fires, place.x, place.z, place.x, place.z, feet, view.own);
}

/** `PathQuery.burnsAt`, with the fires that it remembers among the fires. */
export const burnsAt = (view: View, place: Point): boolean =>
  view.paths?.burnsAt(place, view.own.radius) === true || burnsKept(view, place);
