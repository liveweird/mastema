// Where what is drawn at a light hangs from, or stands on. No engine here, so that tests run it in Node.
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

/**
 * How wide a box is along x and along z, in metres, at the least, to be a floor under a fire. What
 * is narrower holds the fire, as a bowl, a basket and a bed of logs do.
 */
export const FLOOR_WIDTH = 1.5;

/**
 * The height of what is straight under a point: the top of the highest box there that reaches no
 * higher than the point and is `width` metres wide or more. Over nothing there is none.
 */
export function groundAt(
  boxes: readonly RoomBox[],
  { x, y, z }: Point,
  width = 0,
): number | undefined {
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

/**
 * The underside of the lowest floor that lies over a point or over a place within `radius` of it, or
 * Infinity. A beam is no floor: what rises passes beside it.
 */
export function ceilingAt(boxes: readonly RoomBox[], { x, y, z }: Point, radius: number): number {
  let ceiling = Number.POSITIVE_INFINITY;
  for (const { centre, size } of boxes) {
    const bottom = centre.y - size.y / 2;
    if (bottom < y || bottom >= ceiling || Math.min(size.x, size.z) < FLOOR_WIDTH) continue;
    if (Math.abs(x - centre.x) >= size.x / 2 + radius) continue;
    if (Math.abs(z - centre.z) >= size.z / 2 + radius) continue;
    ceiling = bottom;
  }
  return ceiling;
}
