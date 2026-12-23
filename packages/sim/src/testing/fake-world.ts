// `apps/game/scripts/physics-probe.mjs` runs this file in plain Node, so its imports name the `.ts`.
import { createSweep } from '../sweep.ts';
import type { Box, IWorldQuery, Point } from '../world-query.ts';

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
  readonly sweep: IWorldQuery['sweep'];

  constructor(boxes: readonly Box[]) {
    this.#boxes = boxes;
    this.sweep = createSweep(boxes);
  }

  lineOfSight(from: Point, to: Point): boolean {
    return !this.#boxes.some((box) => crosses(from, to, box));
  }
}
