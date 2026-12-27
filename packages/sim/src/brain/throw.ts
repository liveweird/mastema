// Whether a dodge or a leap would end in a fall, or on a rim on which the body hangs (decision 32 of
// docs/milestones/m4.md), and where a leap ends. The way is asked of the movement's own move
// (`stride.ts`), tick by tick, so that the brain and the body never take two ways. docs/design/ai.md
// says the same in words.
import { unitOf } from '../angles';
import { footingAt } from '../footing';
import { atOneHeight, type Crowd, meetBody, type Mover, shapeOf, stride } from '../stride';
import { CLEARANCE, type Point, type SweepHit } from '../world-query';
import type { Other, View } from './view';

/**
 * How far apart the places are at which it asks for the ground on a floor that is level, in metres:
 * less than any body is wide, so that no place where one would fall lies between two of them.
 */
const EVERY = 0.25;

// Scratch, made once so that a tick allocates nothing.
const way = { x: 0, z: 0 };
const mover: Mover = { position: { x: 0, y: 0, z: 0 }, radius: 0, height: 0 };
const terrain = { world: null as unknown as View['world'], bottom: 0 };
const to = { x: 0, y: 0, z: 0 };
const at = { x: 0, y: 0, z: 0 };
const footed = { y: 0 };
const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };

/** Whether it knows where that one stands, and their two bodies can meet. */
const isAbout = ({ own }: View, { known, height }: Other): boolean =>
  (known.seen || known.heard) && atOneHeight(own.position.y, own.height, known.place.y, height);

/** Whether one that it knows of is near enough to be met on a throw of `length` metres. */
function isNear(view: View, length: number): boolean {
  const { x, z } = view.own.position;
  for (const other of view.others) {
    if (!isAbout(view, other)) continue;
    const dx = other.known.place.x - x;
    const dz = other.known.place.z - z;
    const reach = length + view.own.radius + other.radius + CLEARANCE;
    if (dx * dx + dz * dz < reach * reach) return true;
  }
  return false;
}

/**
 * Whether the whole straight way is open floor at its own height: no box is in it, and the ground
 * under its middle is that height all along. With nobody in the way the movement goes straight along
 * it, and no tick need be asked.
 */
function isLevelFloor(view: View, length: number): boolean {
  const { own, world } = view;
  const { position, radius } = own;
  to.x = position.x + way.x * length;
  to.y = position.y;
  to.z = position.z + way.z * length;
  if (world.sweep(shapeOf(radius, own.height), position, to, hit)) return false;
  for (let count = 0, share = 0; share < length; count += 1) {
    share = Math.min(length, count * EVERY);
    at.x = position.x + way.x * share;
    at.y = position.y;
    at.z = position.z + way.z * share;
    if (footingAt(world, radius, at, at.y, footed) !== 'ground' || footed.y !== position.y) {
      return false;
    }
  }
  return true;
}

/** Those that it knows of, each where it knows him to be: the one it fights too. */
const known: Crowd & { view: View | null } = {
  view: null,
  meet(moving, x, z, into, stopped) {
    const { view } = this;
    if (!view) return false;
    let met = false;
    const { y } = moving.position;
    for (const other of view.others) {
      const { place, seen, heard } = other.known;
      if (!(seen || heard) || !atOneHeight(y, moving.height, place.y, other.height)) continue;
      if (meetBody(moving, place, other.radius, x, z, into, stopped || met)) met = true;
    }
    return met;
  },
};

/**
 * Makes so many moves of `length` metres along the way, as the movement would, and returns whether a
 * fall begins in one of them.
 */
function moves(crowd: Crowd | null, length: number, ticks: number, thrown: boolean): boolean {
  const { position } = mover;
  for (let tick = 0; tick < ticks; tick += 1) {
    const { x, y, z } = position;
    if (stride(terrain, mover, crowd, way.x * length, way.z * length, thrown) !== null) return true;
    // Held where it is, every tick after would give the same.
    if (position.x === x && position.y === y && position.z === z) break;
  }
  return false;
}

/** The throw, among these bodies or among none. */
function ends(
  view: View,
  crowd: Crowd | null,
  length: number,
  ticks: number,
  creep: number,
  creeps: number,
): boolean {
  const { own } = view;
  const { position } = mover;
  position.x = own.position.x;
  position.y = own.position.y;
  position.z = own.position.z;
  mover.radius = own.radius;
  mover.height = own.height;
  terrain.world = view.world;
  terrain.bottom = view.bottom;
  moves(crowd, creep, creeps, false);
  if (moves(crowd, length / ticks, ticks, true)) return true;
  return footingAt(view.world, own.radius, position, position.y, footed) === 'hang';
}

/**
 * Whether a throw of `length` metres in `ticks` ticks along x, z would carry it over an edge or leave
 * it hanging on one, though it first creeps on for `creeps` ticks of `creep` metres each. It is asked
 * with nobody in the way, for whoever stands there may be gone, the one it fights too, and then with
 * all that it knows of where they stand, for one may send it aside. One who moves into the way
 * meanwhile it cannot reckon with.
 */
export function carriesOff(
  view: View,
  x: number,
  z: number,
  length: number,
  ticks: number,
  creep = 0,
  creeps = 0,
): boolean {
  if (!unitOf(x, z, way)) return false;
  const whole = length + creep * creeps;
  const open = isLevelFloor(view, whole);
  if (!open && ends(view, null, length, ticks, creep, creeps)) return true;
  if (!isNear(view, whole)) return false;
  known.view = view;
  return ends(view, known, length, ticks, creep, creeps);
}

/**
 * Writes into `out` where a throw as in `carriesOff` would leave its feet, among the bodies that it
 * knows of: of one that carries over an edge, where the fall begins.
 */
export function throwEnd(
  view: View,
  x: number,
  z: number,
  length: number,
  ticks: number,
  creep: number,
  creeps: number,
  out: { x: number; y: number; z: number },
): void {
  const { own } = view;
  let end: Readonly<Point> = own.position;
  if (unitOf(x, z, way)) {
    const near = isNear(view, length + creep * creeps);
    known.view = view;
    ends(view, near ? known : null, length, ticks, creep, creeps);
    end = mover.position;
  }
  out.x = end.x;
  out.y = end.y;
  out.z = end.z;
}
