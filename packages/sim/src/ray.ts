// How far a straight line gets through a world of boxes. Arrows fly by this in the game and in tests
// alike, so that both worlds stop them at the same place (ADR 0004).
import type { Box, IWorldQuery, Point } from './world-query.ts';

const AXES = ['x', 'y', 'z'] as const;

/**
 * How far along the line it enters the inside of the box, from 0 at `from` to 1 at `to`; Infinity
 * when it never does. To touch a face or an edge is not to enter.
 */
export function entersAt(from: Point, to: Point, { centre, size }: Box): number {
  // The part of the line that is inside on every axis so far.
  let enter = 0;
  let leave = 1;
  for (const axis of AXES) {
    const min = centre[axis] - size[axis] / 2;
    const max = centre[axis] + size[axis] / 2;
    const start = from[axis];
    const length = to[axis] - start;
    if (length === 0) {
      if (start <= min || start >= max) return Infinity;
      continue;
    }
    const a = (min - start) / length;
    const b = (max - start) / length;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter < leave ? enter : Infinity;
}

/** The `ray` of a world made of these boxes. It looks at every box each time, as `sweep` does. */
export function createRay(boxes: readonly Box[]): IWorldQuery['ray'] {
  return (from: Point, to: Point): number => {
    let first = Infinity;
    for (const box of boxes) first = Math.min(first, entersAt(from, to, box));
    return first;
  };
}
