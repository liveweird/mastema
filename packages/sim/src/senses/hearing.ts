// What is heard: the loudest thing the other did this tick carries `noise × hearing` metres, the
// same on every side (decision 16 of docs/milestones/m1.md).
import type { SimCharacter } from '../characters';
import { straightWay } from '../sound';
import type { IWorldQuery, Point } from '../world-query';

/**
 * How far a sound travels between two points, in metres: by the doorways in a world that has them,
 * and straight elsewhere.
 */
export function soundDistance(world: IWorldQuery, from: Point, to: Point): number {
  return world.sound ? world.sound(from, to) : straightWay(from, to);
}

/** How far the loudest thing that `other` did this tick carries to `observer`, in metres. */
export const soundCarries = (observer: SimCharacter, other: SimCharacter): number =>
  other.noise * observer.stats.hearing;

/** Whether `observer` hears what `other` did this tick. */
export function hears(world: IWorldQuery, observer: SimCharacter, other: SimCharacter): boolean {
  if (other.noise <= 0) return false;
  const carries = soundCarries(observer, other);
  // The straight way first: no way by doorways is shorter, and it is the cheaper one to ask.
  if (carries < straightWay(other.position, observer.position)) return false;
  return !world.sound || carries >= world.sound(other.position, observer.position);
}
