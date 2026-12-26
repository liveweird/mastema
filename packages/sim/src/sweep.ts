// How far a body gets through a world of boxes. Characters move by this in the game and in tests
// alike: it is exact, so that a body can always leave what it touches (ADR 0004).
import { createNear, type Near } from './near.ts';
import {
  type Body,
  type Box,
  type IWorldQuery,
  type Point,
  STEP,
  type SweepHit,
} from './world-query.ts';

/**
 * How deep a move may take a body into a box, in metres. A body that a sweep has put against a box
 * is there to within rounding, and it must still be able to slide along the box and leave it.
 */
export const TOUCH = 1e-9;
/**
 * How deep a body must be to count as inside, where it can no longer move. Well over `TOUCH`, so
 * that no move, whatever its rounding, ends inside.
 */
export const INSIDE = 1e-8;

/**
 * A box further than this from all that a question could touch is passed over, in metres. Rounding
 * is far less, so that passing it over changes no result.
 */
export const CLEAR = 1e-3;

/**
 * Whether `top` is more than a step above `feet`: the one comparison with `STEP` (ADR 0009). What is
 * exactly a step higher is within the step at every height, whatever the rounding. So feet are over
 * a drop when they are more than a step above the ground, and what can be climbed can be walked down.
 */
export function moreThanStep(top: number, feet: number): boolean {
  return top > feet + STEP + TOUCH;
}

/**
 * Whether the top of the box is more than a step above `from`. Only such a box can stop a body there,
 * and only the others can be under its feet (`ground.ts`): no box is ever both.
 */
export function overStep(from: Point, { centre, size }: Box): boolean {
  return moreThanStep(centre.y + size.y / 2, from.y);
}

/** Whether the box is at a height where a body moving from `from` could meet it. */
export function level({ height }: Body, from: Point, box: Box): boolean {
  return box.centre.y - box.size.y / 2 < from.y + height && overStep(from, box);
}

/**
 * How deep a circle reaches into the box's footprint, less than 0 when they are apart. `out` gets
 * the shortest way out of it.
 */
export function depth({ centre, size }: Box, from: Point, radius: number, out: SweepHit): number {
  const left = centre.x - size.x / 2 - from.x;
  const right = from.x - centre.x - size.x / 2;
  const far = centre.z - size.z / 2 - from.z;
  const near = from.z - centre.z - size.z / 2;
  // From the nearest point of the footprint to the middle of the circle.
  const x = Math.max(right, 0) - Math.max(left, 0);
  const z = Math.max(near, 0) - Math.max(far, 0);
  const apart = Math.sqrt(x * x + z * z);
  if (apart > 0) {
    out.normalX = x / apart;
    out.normalZ = z / apart;
    return radius - apart;
  }
  // The middle is over the footprint, so the shortest way out is through the nearest face.
  const least = Math.max(left, right, far, near);
  out.normalX = least === left ? -1 : least === right ? 1 : 0;
  out.normalZ = out.normalX !== 0 ? 0 : least === far ? -1 : 1;
  return radius - least;
}

/**
 * Lowers `first` to the moment, as a share of the move, when the circle reaches a face. One axis
 * runs across the face, `at` and `move` on it, and the other along it.
 */
function meetFace(
  first: SweepHit,
  axis: 'x' | 'z',
  [at, move, min, max]: readonly [number, number, number, number],
  [besideAt, besideMove, besideMin, besideMax]: readonly [number, number, number, number],
  radius: number,
): void {
  if (move === 0) return;
  // Only the face that looks back along the move can be reached.
  const way = move > 0 ? 1 : -1;
  const side = move > 0 ? min - radius : max + radius;
  if ((side - at) * way < -INSIDE) return;
  const share = Math.max(0, (side - at) / move);
  const beside = besideAt + besideMove * share;
  if (share >= first.fraction || beside < besideMin || beside > besideMax) return;
  first.fraction = share;
  first.normalX = axis === 'x' ? -way : 0;
  first.normalZ = axis === 'z' ? -way : 0;
}

/** As `meetFace`, for the rounded part about one corner of the footprint. */
function meetCorner(
  first: SweepHit,
  from: Point,
  moveX: number,
  moveZ: number,
  cornerX: number,
  cornerZ: number,
  radius: number,
): void {
  const x = cornerX - from.x;
  const z = cornerZ - from.z;
  const towards = x * moveX + z * moveZ;
  if (towards <= 0) return;
  const lengthSquared = moveX * moveX + moveZ * moveZ;
  const across = x * moveZ - z * moveX;
  // At 0 or less the middle of the circle passes the corner a radius away or more.
  const inside = radius * radius * lengthSquared - across * across;
  if (inside <= 0) return;
  const share = Math.max(0, (towards - Math.sqrt(inside)) / lengthSquared);
  if (share >= first.fraction) return;
  const normalX = moveX * share - x;
  const normalZ = moveZ * share - z;
  const length = Math.sqrt(normalX * normalX + normalZ * normalZ);
  first.fraction = share;
  first.normalX = normalX / length;
  first.normalZ = normalZ / length;
}

/**
 * The first moment of the move at which the circle reaches the box's footprint, grown by the
 * radius: faces first and then corners. `first.fraction` stays above 1 if it never does.
 */
export function meet(
  { centre, size }: Box,
  from: Point,
  to: Point,
  radius: number,
  first: SweepHit,
): void {
  const minX = centre.x - size.x / 2;
  const maxX = centre.x + size.x / 2;
  const minZ = centre.z - size.z / 2;
  const maxZ = centre.z + size.z / 2;
  const moveX = to.x - from.x;
  const moveZ = to.z - from.z;
  const x = [from.x, moveX, minX, maxX] as const;
  const z = [from.z, moveZ, minZ, maxZ] as const;

  first.fraction = Infinity;
  meetFace(first, 'x', x, z, radius);
  meetFace(first, 'z', z, x, radius);
  meetCorner(first, from, moveX, moveZ, minX, minZ, radius);
  meetCorner(first, from, moveX, moveZ, minX, maxZ, radius);
  meetCorner(first, from, moveX, moveZ, maxX, minZ, radius);
  meetCorner(first, from, moveX, moveZ, maxX, maxZ, radius);
}

function write(into: SweepHit, { fraction, normalX, normalZ }: SweepHit): void {
  into.fraction = fraction;
  into.normalX = normalX;
  into.normalZ = normalZ;
}

/** Whether the footprint lies wholly beside the rectangle that the circle passes over. */
export function isBeside({ centre, size }: Box, from: Point, to: Point, radius: number): boolean {
  const reachX = size.x / 2 + radius + CLEAR;
  const reachZ = size.z / 2 + radius + CLEAR;
  return (
    Math.min(from.x, to.x) - centre.x > reachX ||
    centre.x - Math.max(from.x, to.x) > reachX ||
    Math.min(from.z, to.z) - centre.z > reachZ ||
    centre.z - Math.max(from.z, to.z) > reachZ
  );
}

/**
 * The `sweep` of a world made of these boxes. It looks at those that `near` finds about the move,
 * which has to be the grid of the same boxes. It finds them in no order, so of two that stop a move
 * alike, the one that comes first in `boxes` counts.
 */
export function createSweep(boxes: readonly Box[], near?: Near): IWorldQuery['sweep'];
/** A list with gaps, which count for nothing, comes with the grid of all boxes that may fill it. */
export function createSweep(boxes: readonly (Box | undefined)[], near: Near): IWorldQuery['sweep'];
export function createSweep(
  boxes: readonly (Box | undefined)[],
  near: Near = createNear(boxes as readonly Box[]),
): IWorldQuery['sweep'] {
  /** Scratch space, so that a sweep makes no hit of its own. */
  const found: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };

  return (body: Body, from: Point, to: Point, hit: SweepHit): boolean => {
    // Every box that `isBeside` lets through is among these.
    const count = near.find(from, to, body.radius + CLEAR);

    // A body that starts inside gets the way out of the box it is deepest in.
    let deepest = INSIDE;
    let deepestIndex = -1;
    for (let at = 0; at < count; at += 1) {
      const index = near.found[at] ?? 0;
      const box = boxes[index];
      if (!box || isBeside(box, from, to, body.radius) || !level(body, from, box)) continue;
      const into = depth(box, from, body.radius, found);
      if (into < deepest || (into === deepest && index > deepestIndex)) continue;
      deepest = into;
      deepestIndex = index;
      found.fraction = 0;
      write(hit, found);
    }
    if (deepest > INSIDE) return true;

    let first = Infinity;
    let firstIndex = -1;
    for (let at = 0; at < count; at += 1) {
      const index = near.found[at] ?? 0;
      const box = boxes[index];
      if (!box || isBeside(box, from, to, body.radius) || !level(body, from, box)) continue;
      // Whether the move goes into the box at all, not only up to it or along it.
      meet(box, from, to, body.radius - TOUCH, found);
      if (found.fraction > 1) continue;
      // Where it touches the box on the way in.
      meet(box, from, to, body.radius, found);
      if (found.fraction > first || (found.fraction === first && index > firstIndex)) continue;
      first = found.fraction;
      firstIndex = index;
      write(hit, found);
    }
    return first <= 1;
  };
}
