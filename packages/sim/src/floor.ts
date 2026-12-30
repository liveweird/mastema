// The floor under a thing that stands or hangs over it, by the boxes of a room. What holds the thing
// up is narrower than a floor, so the question to the world, `ground`, would answer with its top.
import type { Box, Point } from './world-query';

/**
 * How wide a box is along x and along z, in metres, at the least, to be a floor under a fire. What
 * is narrower holds the fire, as a bowl, a basket and a bed of logs do.
 */
export const FLOOR_WIDTH = 1.5;

/**
 * The height of what is straight under a point: the top of the highest box there that reaches no
 * higher than the point and is `width` metres wide or more. Over nothing there is none.
 */
export function groundAt(boxes: readonly Box[], { x, y, z }: Point, width = 0): number | undefined {
  let ground: number | undefined;
  for (const { centre, size } of boxes) {
    const top = centre.y + size.y / 2;
    if (top > y || (ground !== undefined && top <= ground)) continue;
    if (Math.abs(x - centre.x) > size.x / 2 || Math.abs(z - centre.z) > size.z / 2) continue;
    if (Math.min(size.x, size.z) < width) continue;
    ground = top;
  }
  return ground;
}
