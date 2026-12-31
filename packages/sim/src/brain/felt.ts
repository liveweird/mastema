// The fire that a brain last felt: once it has had its reaction to it, it keeps out of it in its
// steering as out of a pyre, for as long as the longest thing of the run burns. No route knows of
// it. Every question of a brain about fires goes through here. docs/design/ai.md says the same in
// words.
import { burnsOn, MARGIN, untilFire } from '../paths/grid';
import { secondsToTicks } from '../time';
import { CLEARANCE, type Point, type SweepHit } from '../world-query';
import type { View } from './view';

// Scratch, made once so that a tick allocates nothing.
const fire = { x: 0, y: 0, z: 0, radius: 0, edge: 0 };
const fires = [fire];
const body = { radius: 0, height: 0 };
const to = { x: 0, y: 0, z: 0 };
const found: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };

/**
 * Writes into `fire` the one that it keeps out of, round its flame as far as that burns this body.
 * Returns false when it keeps out of none.
 */
function recalls({ own, lore, personality, tick }: View): boolean {
  const { first, felt, from, reach } = own.flames;
  if (felt < 0 || tick - felt > lore.burnsFor) return false;
  if (tick - first < secondsToTicks(personality.reaction)) return false;
  fire.x = from.x;
  fire.y = from.y;
  fire.z = from.z;
  fire.radius = reach;
  return true;
}

/** Whether a step of this length along a unit vector takes it into the fire that it remembers. */
export function entersFelt(view: View, x: number, z: number, length: number): boolean {
  if (!recalls(view)) return false;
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

// For the way out of the flames alone, the next two leave out the fire that it felt: that does not
// bar its own way out.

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

/** `PathQuery.untilFire` for its own walk, with the fire that it felt among the fires. */
export function untilWay(view: View, from: Point, to: Point, hit: SweepHit): number {
  const { radius, height } = view.own;
  const free = view.paths?.untilFire(from, to, hit, radius) ?? 1;
  if (!recalls(view)) return free;
  const feet = Math.min(from.y, to.y);
  body.radius = radius;
  body.height = Math.abs(from.y - to.y) + height;
  const before = untilFire(fires, from, to, found, feet, body);
  if (before >= free) return free;
  hit.normalX = found.normalX;
  hit.normalZ = found.normalZ;
  return before;
}

/** `PathQuery.burnsAt`, with the fire that it felt among the fires. */
export function burnsAt(view: View, place: Point): boolean {
  if (view.paths?.burnsAt(place, view.own.radius)) return true;
  if (!recalls(view)) return false;
  // A place in the air counts as the floor below it, as for the paths.
  const under = view.world.ground(0, place);
  const feet = under > -Infinity ? under : place.y;
  return burnsOn(fires, place.x, place.z, place.x, place.z, feet, view.own);
}
