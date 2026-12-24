// Where a wall torch hangs from. No engine here, so that tests run it in Node.
import type { RoomBox } from '@mastema/contracts';
import type { Point } from '@mastema/sim';

/** Where the holder of a torch starts and ends, in metres below its flame. */
export const HOLDER = { bottom: 0.47, top: 0.38 };

/**
 * The nearest point of a wall at the holder of a torch with its flame here, seen from above. A
 * wall-mounted torch reaches out from it.
 */
export function wallBehind(boxes: readonly RoomBox[], flame: Point): Point | undefined {
  const height = flame.y - HOLDER.top;
  let nearest: Point | undefined;
  let best = Number.POSITIVE_INFINITY;
  for (const { stone, centre, size } of boxes) {
    if (stone === 'floor' || Math.abs(height - centre.y) > size.y / 2) continue;
    const within = (value: number, axis: 'x' | 'z'): number =>
      Math.min(centre[axis] + size[axis] / 2, Math.max(centre[axis] - size[axis] / 2, value));
    const point = { x: within(flame.x, 'x'), y: height, z: within(flame.z, 'z') };
    const distance = Math.hypot(point.x - flame.x, point.z - flame.z);
    if (distance < best) {
      nearest = point;
      best = distance;
    }
  }
  return nearest;
}
