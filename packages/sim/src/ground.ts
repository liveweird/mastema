// What lies under a body: the highest top of the boxes below it. Plain arithmetic, so that the game
// and the tests stand a body at the same height (ADR 0009).
import { createNear, type Near } from './near.ts';
import { CLEAR, depth, overStep, TOUCH } from './sweep.ts';
import type { Box, IWorldQuery, Point, SweepHit } from './world-query.ts';

/** `depth` writes the way out of the box here, which nobody asks of the ground. */
const out: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };

/**
 * Whether the top of the box is one that a disc of this radius at `at` may stand on. It is no more
 * than a step above `at`, by the sweep's own test, and the box lies under the disc by the sweep's
 * own measure. The border counts, whatever the rounding: a point on a face of the box lies over it,
 * and so does a disc that only touches an edge.
 */
export function liesUnder(box: Box, radius: number, at: Point): boolean {
  return !overStep(at, box) && depth(box, at, radius, out) >= -TOUCH;
}

/**
 * The `ground` of a world made of these boxes. It looks at those that `near` finds about the place,
 * which has to be the grid of the same boxes.
 */
export function createGround(boxes: readonly Box[], near?: Near): IWorldQuery['ground'];
/** A list with gaps, as for `createSweep`. */
export function createGround(
  boxes: readonly (Box | undefined)[],
  near: Near,
): IWorldQuery['ground'];
export function createGround(
  boxes: readonly (Box | undefined)[],
  near: Near = createNear(boxes as readonly Box[]),
): IWorldQuery['ground'] {
  return (radius: number, at: Point): number => {
    const count = near.find(at, at, radius + CLEAR);
    let highest = -Infinity;
    for (let one = 0; one < count; one += 1) {
      const box = boxes[near.found[one] ?? 0];
      if (box && liesUnder(box, radius, at)) {
        highest = Math.max(highest, box.centre.y + box.size.y / 2);
      }
    }
    return highest;
  };
}
