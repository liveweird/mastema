// How a torch that no hand holds is drawn: where its stick is and how its flame stands, lying or in
// the air. It goes by the simulation and the tick alone. No engine here, so that tests run it in
// Node.
import { type Point, TICKS_PER_SECOND } from '@mastema/sim';

import type { Thrown } from '../flight';
import { SCREEN_RIGHT } from '../render/camera';

/** How fast a thrown torch turns over, in degrees a second. */
export const TUMBLE = 640;

/** How a flame stands. */
export interface FlamePose {
  /** How tall, as a share of a flame in a hand. */
  stretch: number;
  /** How far its tips are blown to the right of the picture, in metres. */
  blown: number;
  /** Each tongue comes this far behind the one before it, in metres, against `along`. */
  trail: number;
  /** The way it flies, level and of length 1; 0, 0 while it does not. */
  along: { x: number; z: number };
}

/** In a hand or a holder. */
const UPRIGHT = { stretch: 1, blown: 0, trail: 0 };
/** Lower than one that stands, and leaning away from the stick, which points right. */
const ON_THE_FLOOR = { stretch: 0.75, blown: -0.14, trail: 0 };
/** Torn out long behind it. */
const IN_THE_AIR = { stretch: 0.8, blown: 0.3, trail: 0.16 };

export const createFlamePose = (): FlamePose => ({ ...UPRIGHT, along: { x: 0, z: 0 } });

/**
 * Writes into `out` how the flame stands of a torch that is in a hand or a holder, unless it `lies`
 * or is in the air on a way, `thrown`.
 */
export function flamePoseOf(lies: boolean, thrown: Thrown | null, out: FlamePose): FlamePose {
  const { along } = out;
  along.x = thrown ? thrown.to.x - thrown.from.x : 0;
  along.z = thrown ? thrown.to.z - thrown.from.z : 0;
  const far = Math.hypot(along.x, along.z);
  if (far > 0) {
    along.x /= far;
    along.z /= far;
  }
  const pose = thrown ? IN_THE_AIR : lies ? ON_THE_FLOOR : UPRIGHT;
  out.stretch = pose.stretch;
  // In the air against the way it goes, as that way looks in the picture.
  out.blown = thrown
    ? -pose.blown * (along.x * SCREEN_RIGHT.x + along.z * SCREEN_RIGHT.z)
    : pose.blown;
  out.trail = pose.trail;
  return out;
}

/** Writes into `out` where the tongue of this place of a flame at `at` stands. */
export function tongueAt(
  at: Point,
  { along, trail }: FlamePose,
  place: number,
  out: { x: number; y: number; z: number },
): { x: number; y: number; z: number } {
  out.x = at.x - along.x * trail * place;
  out.y = at.y;
  out.z = at.z - along.z * trail * place;
  return out;
}

/** How far a torch in the air has turned over, in degrees, `part` of the way through a tick. */
export const tumbled = ({ since }: Thrown, tick: number, part: number): number =>
  (Math.max(0, tick - since - 1 + part) / TICKS_PER_SECOND) * TUMBLE;
