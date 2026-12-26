// How far a body gets on a straight line on its floor: up and down the steps of a stair, and not over
// an edge. It goes by the movement's own rule (`footing.ts`), looked at every 25 cm (decision 31 of
// docs/milestones/m4.md). docs/design/ai.md says the same in words.
import { footingAt, OFF, withinStep } from '../footing';
import { CLEARANCE, type IWorldQuery, type Point, type SweepHit } from '../world-query';

/** How far apart the places are at which it asks for the ground, in metres. */
const EVERY = 0.25;

/** How far a body got. `floorWalk` writes it. */
export interface Walked {
  /** How much of the way was free, from 0 to 1. */
  fraction: number;
  /** Whether an edge ended it, and not something solid. */
  edge: boolean;
  /** A unit vector on the floor, out of what ended it; as it was when nothing did. */
  normalX: number;
  normalZ: number;
  /** The height at which the body stands where it got to. */
  y: number;
  /** Whether it has no ground under its middle there, as one who hangs on a rim. */
  hangs: boolean;
}

export const createWalked = (): Walked => ({
  fraction: 1,
  edge: false,
  normalX: 0,
  normalZ: 0,
  y: 0,
  hangs: false,
});

// Scratch, made once so that a tick allocates nothing.
const body = { radius: 0, height: 0 };
const from = { x: 0, y: 0, z: 0 };
const to = { x: 0, y: 0, z: 0 };
const at = { x: 0, y: 0, z: 0 };
const footed = { y: 0 };
const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };

/** The line that is walked: its start, its unit vector and its length. */
const line = { x: 0, z: 0, wayX: 0, wayZ: 0, length: 0 };

function placeAt(share: number, y: number, out: { x: number; y: number; z: number }): void {
  out.x = line.x + line.wayX * line.length * share;
  out.y = y;
  out.z = line.z + line.wayZ * line.length * share;
}

/**
 * The share of the line at which something solid stops the body that goes at the height `y` from the
 * share `a` to the share `b`, or `b` when nothing does. It writes the normal of what stops it.
 */
function solid(world: IWorldQuery, a: number, b: number, y: number, out: Walked): number {
  placeAt(a, y, from);
  placeAt(b, y, to);
  if (!world.sweep(body, from, to, hit)) return b;
  out.normalX = hit.normalX;
  out.normalZ = hit.normalZ;
  return a + (b - a) * hit.fraction;
}

/** Whether the body at the height `y` would be further off its ground at x, z than `off`. */
function leaves(
  world: IWorldQuery,
  radius: number,
  x: number,
  z: number,
  y: number,
  off: number,
): boolean {
  at.x = x;
  at.y = y;
  at.z = z;
  return OFF[footingAt(world, radius, at, y, footed)] > off;
}

/**
 * Writes the way out of the edge that lies between the shares `a` and `b` of the line. Every edge runs
 * along x or z, so it is the one of the two along which the body leaves its ground by itself.
 */
function edgeNormal(
  world: IWorldQuery,
  radius: number,
  a: number,
  b: number,
  y: number,
  off: number,
  out: Walked,
): void {
  const { x, z, wayX, wayZ, length } = line;
  const alongX = leaves(world, radius, x + wayX * length * b, z + wayZ * length * a, y, off);
  const alongZ = leaves(world, radius, x + wayX * length * a, z + wayZ * length * b, y, off);
  const nx = alongZ && !alongX ? 0 : -wayX;
  const nz = alongX && !alongZ ? 0 : -wayZ;
  const long = Math.sqrt(nx * nx + nz * nz) || 1;
  out.normalX = nx / long;
  out.normalZ = nz / long;
}

/**
 * How far a body of this radius and height gets that walks `length` metres from `start`, with its feet
 * at `start.y`, along the unit vector `wayX`, `wayZ`, written into `out`. On a floor that is flat it
 * is one sweep, and the ground is asked along what that left free.
 *
 * One who is `thrown`, by a dodge or a leap, goes too far in a tick to take the steps one by one: what
 * lies more than a step below where it was half a metre back is an edge to it, as is the side of a
 * stair that it comes down.
 */
export function floorWalk(
  world: IWorldQuery,
  radius: number,
  height: number,
  start: Point,
  wayX: number,
  wayZ: number,
  length: number,
  out: Walked,
  thrown = false,
): void {
  body.radius = radius + CLEARANCE;
  body.height = height;
  line.x = start.x;
  line.z = start.z;
  line.wayX = wayX;
  line.wayZ = wayZ;
  line.length = length;
  let y = start.y;
  out.edge = false;
  out.y = y;
  let stop = solid(world, 0, 1, y, out);
  at.x = start.x;
  at.y = y;
  at.z = start.z;
  let off = OFF[footingAt(world, radius, at, y, footed)];
  out.hangs = off === OFF.hang;
  let done = 0;
  // The height of the sample before the last.
  let back = y;
  let last = y;
  for (let count = 1; done < 1;) {
    const sample = Math.min(1, (count * EVERY) / length);
    const share = Math.min(sample, stop);
    placeAt(share, y, at);
    const footing = footingAt(world, radius, at, y, footed);
    const dropped = thrown && footed.y < back && !withinStep(back, footed.y);
    if (OFF[footing] > off || dropped) {
      edgeNormal(world, radius, done, share, y, off, out);
      out.edge = true;
      out.fraction = done;
      return;
    }
    off = OFF[footing];
    out.hangs = footing === 'hang';
    if (footing === 'ground' && footed.y !== y) {
      // A step. It goes over it at the higher of the two heights, and has to have room at the new one.
      const next = footed.y;
      const top = Math.max(y, next);
      const over = solid(world, done, share, top, out);
      const room = over < share || next === top ? over : solid(world, share, share, next, out);
      if (room < share) {
        out.fraction = over < share ? over : done;
        return;
      }
      y = next;
      out.y = y;
      stop = solid(world, share, 1, y, out);
    } else if (share >= stop) {
      out.fraction = stop;
      return;
    }
    done = share;
    if (share === sample) {
      count += 1;
      back = last;
      last = y;
    }
  }
  out.fraction = 1;
}
