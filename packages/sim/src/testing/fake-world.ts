// `apps/game/scripts/physics-probe.mjs` runs this file in plain Node, so its imports name the `.ts`.
import { createRay } from '../ray.ts';
import { createSweep } from '../sweep.ts';
import type { Box, IWorldQuery, Point } from '../world-query.ts';

/** A world of boxes, for tests. */
export class FakeWorld implements IWorldQuery {
  readonly sweep: IWorldQuery['sweep'];
  readonly ray: IWorldQuery['ray'];

  constructor(boxes: readonly Box[]) {
    this.sweep = createSweep(boxes);
    this.ray = createRay(boxes);
  }

  lineOfSight(from: Point, to: Point): boolean {
    return this.ray(from, to) === Infinity;
  }
}
