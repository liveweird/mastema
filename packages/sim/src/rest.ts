// Where a thing that is let go comes to rest: an arrow that comes down, a torch that falls. One rule
// for all of them (decisions 22 and 23 of docs/milestones/m4.md).
import type { Sim } from './sim';
import type { Point } from './world-query';

/** The end of the way down, made once so that a tick allocates nothing. */
const down = { x: 0, y: 0, z: 0 };

/**
 * The height that a thing at `at` comes down to: that of the first thing that the ray straight down
 * meets, or `sim.bottom` with nothing there. With a bottom of 0 it is the sum it always was, to the
 * last bit.
 */
export function restOf({ world, bottom }: Sim, at: Point): number {
  down.x = at.x;
  down.y = bottom;
  down.z = at.z;
  const share = world.ray(at, down);
  return share === Infinity ? bottom : bottom + (at.y - bottom) * (1 - share);
}
