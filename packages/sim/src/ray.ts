// How far a straight line gets through a world of boxes. Arrows fly by this in the game and in tests
// alike, so that both worlds stop them at the same place (ADR 0004).
import { createNear, type Near } from './near.ts';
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

/**
 * The `ray` of a world made of these boxes. It looks at those that `near` finds about the line,
 * which has to be the grid of the same boxes. A line enters no box whose footprint keeps out of the
 * rectangle about it, so the rectangle needs no margin.
 */
export function createRay(boxes: readonly Box[], near?: Near): IWorldQuery['ray'];
/** A list with gaps, as for `createSweep`. */
export function createRay(boxes: readonly (Box | undefined)[], near: Near): IWorldQuery['ray'];
export function createRay(
  boxes: readonly (Box | undefined)[],
  near: Near = createNear(boxes as readonly Box[]),
): IWorldQuery['ray'] {
  return (from: Point, to: Point): number => {
    const count = near.find(from, to, 0);
    let first = Infinity;
    for (let at = 0; at < count; at += 1) {
      const box = boxes[near.found[at] ?? 0];
      if (box) first = Math.min(first, entersAt(from, to, box));
    }
    return first;
  };
}
