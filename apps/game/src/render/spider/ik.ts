// Bends one leg of three parts so that its tip is on a given point, with the knee high. No engine, so
// that tests run it in Node. It allocates nothing.
import type { Vec } from './shape';

/** How far from straight down the last part of a leg leans outward at rest, in radians. */
const LEAN = 0.5;
/** No leg is drawn straighter than this share of its thigh and shin. */
const STRAIGHTEST = 0.992;
/** How much the knee is pushed outward, beside upward. */
const OUTWARD = 0.35;
/** Halvings of the search for the lean that lets a far foot be reached. */
const STEPS = 10;

export interface LegJoints {
  readonly knee: Vec;
  readonly ankle: Vec;
  /** Where the tip really is: the foot that was asked for, unless the leg is too short. */
  readonly tip: Vec;
  /** The side of the leg that is up: the knee's, across the line from hip to ankle. */
  readonly up: Vec;
}

export const createLegJoints = (): LegJoints => ({
  knee: { x: 0, y: 0, z: 0 },
  ankle: { x: 0, y: 0, z: 0 },
  tip: { x: 0, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
});

// What the search for the ankle works from, kept here so that nothing is made each time.
const rest = { x: 0, y: 0, z: 0 };
const straight = { x: 0, y: 0, z: 0 };

/**
 * Puts the ankle where the last part, `last` metres of it, would have it, `share` of the way from
 * its lean at rest to straight. Returns how far that is from the hip.
 */
function ankleAt(
  hip: Readonly<Vec>,
  foot: Readonly<Vec>,
  last: number,
  share: number,
  out: Vec,
): number {
  const x = rest.x + (straight.x - rest.x) * share;
  const y = rest.y + (straight.y - rest.y) * share;
  const z = rest.z + (straight.z - rest.z) * share;
  const part = last / (Math.hypot(x, y, z) || 1);
  out.x = foot.x - x * part;
  out.y = foot.y - y * part;
  out.z = foot.z - z * part;
  return Math.hypot(out.x - hip.x, out.y - hip.y, out.z - hip.z);
}

/**
 * Writes into `out` the joints of a leg from `hip` to `foot`. `outX` and `outZ` are the unit way on
 * the floor from the body out to this leg's side. `straighten`, from 0 to 1, has the last part line
 * up with the way from hip to foot, as a leg that is held up in the air does. Returns whether the tip
 * reaches the foot.
 */
export function solveLeg(
  hip: Readonly<Vec>,
  foot: Readonly<Vec>,
  lengths: readonly [number, number, number],
  outX: number,
  outZ: number,
  straighten: number,
  out: LegJoints,
): boolean {
  const thigh = lengths[0];
  const shin = lengths[1];
  const last = lengths[2];
  const dx = foot.x - hip.x;
  const dy = foot.y - hip.y;
  const dz = foot.z - hip.z;
  const across = Math.hypot(dx, dz);
  const ux = across > 1e-6 ? dx / across : outX;
  const uz = across > 1e-6 ? dz / across : outZ;
  const far = Math.max(1e-6, Math.hypot(dx, dy, dz));
  rest.x = ux * Math.sin(LEAN);
  rest.y = -Math.cos(LEAN);
  rest.z = uz * Math.sin(LEAN);
  straight.x = dx / far;
  straight.y = dy / far;
  straight.z = dz / far;
  const most = (thigh + shin) * STRAIGHTEST;

  let reach = ankleAt(hip, foot, last, straighten, out.ankle);
  let reached = true;
  if (reach > most) {
    if (ankleAt(hip, foot, last, 1, out.ankle) > most) {
      reached = false;
      reach = most;
      out.ankle.x = hip.x + straight.x * most;
      out.ankle.y = hip.y + straight.y * most;
      out.ankle.z = hip.z + straight.z * most;
    } else {
      let low = straighten;
      let high = 1;
      for (let i = 0; i < STEPS; i++) {
        const middle = (low + high) / 2;
        if (ankleAt(hip, foot, last, middle, out.ankle) > most) low = middle;
        else high = middle;
      }
      reach = ankleAt(hip, foot, last, high, out.ankle);
    }
  }
  if (reached) {
    out.tip.x = foot.x;
    out.tip.y = foot.y;
    out.tip.z = foot.z;
  } else {
    out.tip.x = out.ankle.x + straight.x * last;
    out.tip.y = out.ankle.y + straight.y * last;
    out.tip.z = out.ankle.z + straight.z * last;
  }

  const ax = (out.ankle.x - hip.x) / reach;
  const ay = (out.ankle.y - hip.y) / reach;
  const az = (out.ankle.z - hip.z) / reach;
  // Up and outward, made square to the line from hip to ankle.
  let px = outX * OUTWARD;
  let py = 1;
  let pz = outZ * OUTWARD;
  const along = px * ax + py * ay + pz * az;
  px -= ax * along;
  py -= ay * along;
  pz -= az * along;
  const length = Math.hypot(px, py, pz) || 1;
  px /= length;
  py /= length;
  pz /= length;
  const x = (thigh * thigh + reach * reach - shin * shin) / (2 * reach);
  const h = Math.sqrt(Math.max(0, thigh * thigh - x * x));
  out.knee.x = hip.x + ax * x + px * h;
  out.knee.y = hip.y + ay * x + py * h;
  out.knee.z = hip.z + az * x + pz * h;
  out.up.x = px;
  out.up.y = py;
  out.up.z = pz;
  return reached;
}
