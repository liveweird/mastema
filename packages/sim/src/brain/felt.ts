// The fire that a brain last felt: once it has had its reaction to it, it keeps out of it in its
// steering as out of a pyre, for as long as the longest thing of the run burns. No route knows of
// it. Every question of a brain about fires goes through here. docs/design/ai.md says the same in
// words.
import { burnsOn, untilFire } from '../paths/grid';
import { secondsToTicks } from '../time';
import type { Point, SweepHit } from '../world-query';
import type { View } from './view';

// Scratch, made once so that a tick allocates nothing.
const fire = { x: 0, y: 0, z: 0, radius: 0, edge: 0 };
const fires = [fire];
const body = { radius: 0, height: 0 };
const found: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };

/**
 * Writes into `fire` the one that it keeps out of, round its flame as far as where it last felt it.
 * Returns false when it keeps out of none.
 */
function recalls({ own, lore, personality, tick }: View): boolean {
  const { x, z, since, felt, from } = own.flames;
  if (felt < 0 || tick - felt > lore.burnsFor) return false;
  if (tick - since < secondsToTicks(personality.reaction)) return false;
  fire.x = from.x;
  fire.y = from.y;
  fire.z = from.z;
  fire.radius = Math.sqrt((x - from.x) * (x - from.x) + (z - from.z) * (z - from.z));
  return true;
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
