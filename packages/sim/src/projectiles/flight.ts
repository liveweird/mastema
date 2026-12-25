// Where a straight line meets a body. Plain arithmetic, as `ray.ts` is for boxes.
import type { Body, Point } from '../world-query';

/**
 * How far along the line from `from` to `to` it enters a body whose feet are at `feet`, from 0 to 1;
 * Infinity when it does not. The body is an upright cylinder, down to the floor: unlike a walking
 * one it begins at its feet. A line that only touches it does not enter.
 */
export function entersBody(from: Point, to: Point, feet: Point, { radius, height }: Body): number {
  const x = from.x - feet.x;
  const z = from.z - feet.z;
  const moveX = to.x - from.x;
  const moveY = to.y - from.y;
  const moveZ = to.z - from.z;
  // The part of the line inside the circle, by the roots of a quadratic.
  const a = moveX * moveX + moveZ * moveZ;
  const c = x * x + z * z - radius * radius;
  let enter = 0;
  let leave = 1;
  if (a === 0) {
    if (c >= 0) return Infinity;
  } else {
    const b = x * moveX + z * moveZ;
    const inside = b * b - a * c;
    if (inside <= 0) return Infinity;
    const root = Math.sqrt(inside);
    enter = Math.max(enter, (-b - root) / a);
    leave = Math.min(leave, (-b + root) / a);
  }
  // And the part between the feet and the top of the head.
  if (moveY === 0) {
    if (from.y <= feet.y || from.y >= feet.y + height) return Infinity;
  } else {
    const one = (feet.y - from.y) / moveY;
    const other = (feet.y + height - from.y) / moveY;
    enter = Math.max(enter, Math.min(one, other));
    leave = Math.min(leave, Math.max(one, other));
  }
  return enter < leave ? enter : Infinity;
}
