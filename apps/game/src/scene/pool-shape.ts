// How far a pool of oil is drawn each way from its middle: it ends at stone that stands over it, such
// as a wall, and at the edge of what it lies on, such as the top of a crate. The picture alone: whom
// it burns goes by the simulation.
import type { Box, Point } from '@mastema/sim';

/** How many ways it is measured, and so the corners of its outline. */
export const POOL_RAYS = 32;

/** How far apart each way is looked at, in metres. */
const STEP = 0.04;
/** Stone that stands this much over a pool stops it, up to `CLEAR` over it. */
const STOPS = 0.1;
const CLEAR = 0.3;
/** A pool lies on what has its top within this of it, and this much past its edge. */
const HELD = 0.1;
const PAST = 0.05;

/** Whether the pool goes on to this place: something holds it there and nothing stands in it. */
function lies(boxes: readonly Box[], x: number, y: number, z: number): boolean {
  let held = false;
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    if (!box) continue;
    const { centre, size } = box;
    const acrossX = Math.abs(x - centre.x) - size.x / 2;
    const acrossZ = Math.abs(z - centre.z) - size.z / 2;
    if (acrossX > PAST || acrossZ > PAST) continue;
    const top = centre.y + size.y / 2;
    if (Math.abs(top - y) <= HELD) held = true;
    else if (acrossX <= 0 && acrossZ <= 0 && top > y + STOPS && centre.y - size.y / 2 < y + CLEAR) {
      return false;
    }
  }
  return held;
}

/**
 * Writes into `out` how far the pool at `at` reaches each of its `POOL_RAYS` ways, the first along +x
 * and on towards +z: `wanted` of that way, or less. It allocates nothing.
 */
export function reachesOf(
  boxes: readonly Box[],
  at: Point,
  wanted: Float32Array,
  out: Float32Array,
): void {
  for (let ray = 0; ray < POOL_RAYS; ray++) {
    const angle = (ray * 2 * Math.PI) / POOL_RAYS;
    const x = Math.cos(angle);
    const z = Math.sin(angle);
    const most = wanted[ray] ?? 0;
    let reach = 0;
    while (reach < most) {
      const next = Math.min(most, reach + STEP);
      if (!lies(boxes, at.x + x * next, at.y, at.z + z * next)) break;
      reach = next;
    }
    out[ray] = reach;
  }
}
