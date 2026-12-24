// How a brain finds its way without a path: straight at where it wants to go, and round what is in
// the way: the walls, which it asks the world, and the bodies that it knows of.
import { cosDegrees, sinDegrees } from '../angles';
import type { SweepHit } from '../world-query';
import type { Mind } from './mind';
import { pastBodies } from './others';
import type { View } from './view';

/** How far ahead it looks for walls, in metres. */
const AHEAD = 1.2;
/** How much clearance the simulation keeps, and so a brain has to reckon with, in metres. */
const CLEARANCE = 0.01;
/** The turns away from the straight way that it tries on one side, in degrees, the least first. */
const TURNS = [20, 40, 60, 80, 100].map((angle) => ({
  cos: cosDegrees(angle),
  sin: sinDegrees(angle),
}));
/** The last resorts, once neither side is free. */
const BACK = [130, 160, 180].map((angle) => ({ cos: cosDegrees(angle), sin: sinDegrees(angle) }));

export interface Way {
  x: number;
  z: number;
}

// Scratch, made once so that a tick allocates nothing.
const to = { x: 0, y: 0, z: 0 };
const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
const body = { radius: 0, height: 0 };

/** How much of `length` metres along a unit vector its body can go, from 0 to 1. */
export function clearance(view: View, x: number, z: number, length: number): number {
  const { own, world } = view;
  body.radius = own.radius + CLEARANCE;
  body.height = own.height;
  to.x = own.position.x + x * length;
  to.y = own.position.y;
  to.z = own.position.z + z * length;
  const walls = world.sweep(body, own.position, to, hit) ? hit.fraction : 1;
  return pastBodies(view, x, z, length, walls, hit);
}

function tryTurns(
  view: View,
  turns: typeof TURNS,
  side: number,
  x: number,
  z: number,
  length: number,
  out: Way,
): boolean {
  for (const { cos, sin } of turns) {
    const turnedX = x * cos - z * sin * side;
    const turnedZ = x * sin * side + z * cos;
    // A body in the way is found far sooner than a wall, so it is asked first.
    if (pastBodies(view, turnedX, turnedZ, length, 1, hit) < 1) continue;
    if (clearance(view, turnedX, turnedZ, length) < 1) continue;
    out.x = turnedX;
    out.z = turnedZ;
    return true;
  }
  return false;
}

/**
 * Writes into `out` the free way nearest to the unit vector `x`, `z`, for a walk of up to `length`
 * metres. It keeps to the side it has begun to go round, so that it does not turn back and forth
 * before a wall. Returns whether the straight way was free.
 */
export function steer(
  view: View,
  mind: Mind,
  x: number,
  z: number,
  length: number,
  out: Way,
): boolean {
  const ahead = Math.min(length, AHEAD);
  out.x = x;
  out.z = z;
  if (clearance(view, x, z, ahead) >= 1) {
    mind.veer = 0;
    return true;
  }
  if (mind.veer === 0) {
    // The side to which the surface itself sends it.
    mind.veer = x * hit.normalZ - z * hit.normalX >= 0 ? 1 : -1;
  }
  if (tryTurns(view, TURNS, mind.veer, x, z, ahead, out)) return false;
  mind.veer = -mind.veer;
  if (tryTurns(view, TURNS, mind.veer, x, z, ahead, out)) return false;
  if (tryTurns(view, BACK, mind.veer, x, z, ahead, out)) return false;
  // Nowhere to go: it leans on the wall, and the slide does what it can.
  return false;
}
