// How a brain looks for enemies while it knows of none. It goes by its own body and the walls alone:
// the way it looks, until something is near, and then another way that is free for longer.
import { cosDegrees, sinDegrees } from '../angles';
import type { Rng } from '../rng';
import type { Mind } from './mind';
import { clearance, type Way } from './steer';
import type { View } from './view';

/** How near a wall may come before it takes another way, in metres. */
const NEAR = 1.2;
/** How far it looks down each way, in metres. */
const LOOK = 8;
/** A way is worth taking if it is free for this share of the longest. */
const LONG_ENOUGH = 0.6;
/** Back is the last resort. */
const BACK = { cos: -1, sin: 0 };
/** The other ways, as turns from the one it goes, in degrees. */
const TURNS = [-120, -90, -60, -30, 30, 60, 90, 120].map((angle) => ({
  cos: cosDegrees(angle),
  sin: sinDegrees(angle),
}));

interface Turn {
  readonly cos: number;
  readonly sin: number;
}

/** How much of the way that a turn leads to is free, as a share of `LOOK`. */
function free(view: View, { way: { x, z } }: Mind, { cos, sin }: Turn): number {
  return clearance(view, x * cos - z * sin, x * sin + z * cos, LOOK);
}

/** Takes one of the ways that are free for long, or turns back when there is none. */
function turn(view: View, mind: Mind, rng: Rng): void {
  const { way } = mind;
  const { x, z } = way;
  let longest = 0;
  for (const other of TURNS) longest = Math.max(longest, free(view, mind, other));
  let chosen: Turn = BACK;
  let count = 0;
  if (longest * LOOK >= NEAR) {
    // Each that is free for long is as likely as the others: the n-th takes the place of the one
    // chosen before it with a chance of 1 in n.
    for (const other of TURNS) {
      if (free(view, mind, other) < longest * LONG_ENOUGH) continue;
      count += 1;
      if (rng.next() * count < 1) chosen = other;
    }
  }
  way.x = x * chosen.cos - z * chosen.sin;
  way.z = x * chosen.sin + z * chosen.cos;
}

/** Writes the way to walk, a unit vector. The first is the way it faces. */
export function roam(view: View, mind: Mind, rng: Rng, out: Way): void {
  const { way } = mind;
  if (way.x === 0 && way.z === 0) {
    way.x = view.own.facing.x;
    way.z = view.own.facing.z;
  }
  if (clearance(view, way.x, way.z, NEAR) < 1) turn(view, mind, rng);
  out.x = way.x;
  out.z = way.z;
}
