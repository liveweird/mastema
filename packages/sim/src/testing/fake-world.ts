// `apps/game/scripts/physics-probe.mjs` runs this file in plain Node, so its imports name the `.ts`.
import { createGround } from '../ground.ts';
import { createNear } from '../near.ts';
import { createRay } from '../ray.ts';
import { createSweep } from '../sweep.ts';
import type { Box, IWorldQuery, Point } from '../world-query.ts';

/** A world of boxes, for tests. */
export class FakeWorld implements IWorldQuery {
  readonly sweep: IWorldQuery['sweep'];
  readonly ray: IWorldQuery['ray'];
  readonly ground: IWorldQuery['ground'];

  constructor(boxes: readonly Box[]) {
    const near = createNear(boxes);
    this.sweep = createSweep(boxes, near);
    this.ray = createRay(boxes, near);
    this.ground = createGround(boxes, near);
  }

  lineOfSight(from: Point, to: Point): boolean {
    return this.ray(from, to) === Infinity;
  }
}
