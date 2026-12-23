import type { Body, Box, IWorldQuery, Point, STEP, SweepHit } from '../world-query';

const AXES = ['x', 'y', 'z'] as const;

/**
 * `STEP`, again. `apps/game/scripts/physics-probe.mjs` runs this file in plain Node, which cannot
 * follow an import with no file extension, so only types come in. This one must equal `STEP`.
 */
const FOOT: typeof STEP = 0.3;
/**
 * How deep a body must go into a box to be in it, in metres. A body that a sweep has put against a
 * box is there to within rounding, and it must still be able to slide along the box and leave it.
 */
const TOUCH = 1e-9;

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

/** Whether the box is at a height where a body moving from `from` could meet it. */
function level({ height }: Body, from: Point, { centre, size }: Box): boolean {
  return centre.y - size.y / 2 < from.y + height && centre.y + size.y / 2 > from.y + FOOT;
}

/**
 * How deep a circle reaches into the box's footprint, less than 0 when they are apart. `out` gets
 * the shortest way out of it.
 */
function depth({ centre, size }: Box, from: Point, radius: number, out: SweepHit): number {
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
  if ((side - at) * way < -TOUCH) return;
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
function meet(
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

/** A world of boxes, for tests. */
export class FakeWorld implements IWorldQuery {
  readonly #boxes: readonly Box[];
  /** Scratch space for a sweep. */
  readonly #found: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };

  constructor(boxes: readonly Box[]) {
    this.#boxes = boxes;
  }

  lineOfSight(from: Point, to: Point): boolean {
    return !this.#boxes.some((box) => crosses(from, to, box));
  }

  sweep(body: Body, from: Point, to: Point, hit: SweepHit): boolean {
    const found = this.#found;

    // A body that starts inside gets the way out of the box it is deepest in.
    let deepest = TOUCH;
    for (const box of this.#boxes) {
      if (!level(body, from, box)) continue;
      const into = depth(box, from, body.radius, found);
      if (into <= deepest) continue;
      deepest = into;
      found.fraction = 0;
      write(hit, found);
    }
    if (deepest > TOUCH) return true;

    let first = Infinity;
    for (const box of this.#boxes) {
      if (!level(body, from, box)) continue;
      // Whether the move goes into the box at all, not only up to it or along it.
      meet(box, from, to, body.radius - TOUCH, found);
      if (found.fraction > 1) continue;
      // Where it touches the box on the way in.
      meet(box, from, to, body.radius, found);
      if (found.fraction >= first) continue;
      first = found.fraction;
      write(hit, found);
    }
    return first <= 1;
  }
}
