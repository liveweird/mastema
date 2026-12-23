import type { Box, IWorldQuery, Point } from '../world-query';

const AXES = ['x', 'y', 'z'] as const;

/** Whether the line runs through the inside of the box. Touching a face or an edge does not. */
function crosses(from: Point, to: Point, { centre, size }: Box): boolean {
  // The part of the line, from 0 at `from` to 1 at `to`, that is inside on every axis so far.
  let enter = 0;
  let leave = 1;
  for (const axis of AXES) {
    const min = centre[axis] - size[axis] / 2;
    const max = centre[axis] + size[axis] / 2;
    const start = from[axis];
    const length = to[axis] - start;
    if (length === 0) {
      if (start <= min || start >= max) return false;
      continue;
    }
    const a = (min - start) / length;
    const b = (max - start) / length;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter < leave;
}

/** A world of boxes, for tests. */
export class FakeWorld implements IWorldQuery {
  readonly #boxes: readonly Box[];

  constructor(boxes: readonly Box[]) {
    this.#boxes = boxes;
  }

  lineOfSight(from: Point, to: Point): boolean {
    return !this.#boxes.some((box) => crosses(from, to, box));
  }
}
