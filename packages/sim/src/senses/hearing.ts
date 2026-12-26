// What is heard: the loudest thing the other did this tick carries `noise × hearing` metres, the
// same on every side (decision 16 of docs/milestones/m1.md).
import type { SimCharacter } from '../characters';
import type { IWorldQuery, Point } from '../world-query';

/**
 * How far a sound travels between two points, in metres. It is the straight distance for now; M4
 * makes it run along open passages, which is why it asks for the world.
 */
export function soundDistance(_world: IWorldQuery, from: Point, to: Point): number {
  const x = to.x - from.x;
  const y = to.y - from.y;
  const z = to.z - from.z;
  return Math.sqrt(x * x + y * y + z * z);
}

/** How far the loudest thing that `other` did this tick carries to `observer`, in metres. */
export const soundCarries = (observer: SimCharacter, other: SimCharacter): number =>
  other.noise * observer.stats.hearing;

/** Whether `observer` hears what `other` did this tick. */
export function hears(world: IWorldQuery, observer: SimCharacter, other: SimCharacter): boolean {
  return (
    other.noise > 0 &&
    soundCarries(observer, other) >= soundDistance(world, other.position, observer.position)
  );
}
