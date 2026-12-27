// Where a hand gets at. Plain numbers, so that the brain can ask the same of its own hand.
import type { CombatRules } from '@mastema/contracts';

import { cosDegrees } from '../angles';

/** One exactly on the edge of its reach is inside it, whatever the rounding. */
const ROUNDING = 1e-9;
/** Something this near its middle lies at its feet, whichever way it faces, in metres. */
const AT_ITS_FEET = 0.5;

interface OnFloor {
  readonly x: number;
  readonly z: number;
}

/** A place with its height: the feet of one who reaches, or a thing. */
interface Place extends OnFloor {
  readonly y: number;
}

/** Whether a thing is at a height between what a hand gets down to and up to from these feet. */
export const atHandHeight = (
  feet: number,
  thing: number,
  { above, below }: CombatRules['hand'],
): boolean => thing - feet <= above + ROUNDING && thing - feet >= -below - ROUNDING;

/**
 * Whether a thing is near enough to one who stands there, whichever way that one faces: no further
 * from its middle, seen from above, than the reach, and at a height between what the hand gets down
 * to and up to from its feet.
 */
export const isNearHand = (position: Place, thing: Place, hand: CombatRules['hand']): boolean => {
  if (!atHandHeight(position.y, thing.y, hand)) return false;
  const x = thing.x - position.x;
  const z = thing.z - position.z;
  return Math.sqrt(x * x + z * z) <= hand.reach + ROUNDING;
};

/** Whether a thing is near enough to one who stands and faces so, and ahead or at the feet. */
export function inHand(
  position: Place,
  facing: OnFloor,
  thing: Place,
  hand: CombatRules['hand'],
): boolean {
  if (!isNearHand(position, thing, hand)) return false;
  const x = thing.x - position.x;
  const z = thing.z - position.z;
  const far = Math.sqrt(x * x + z * z);
  return (
    far <= AT_ITS_FEET || facing.x * x + facing.z * z >= far * cosDegrees(hand.arc / 2) - ROUNDING
  );
}
