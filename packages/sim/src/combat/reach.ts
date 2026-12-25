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

/** Whether a thing is near enough to one who stands there, whichever way that one faces. */
export const isNearHand = (
  position: OnFloor,
  thing: OnFloor,
  { reach }: CombatRules['hand'],
): boolean => {
  const x = thing.x - position.x;
  const z = thing.z - position.z;
  return Math.sqrt(x * x + z * z) <= reach + ROUNDING;
};

/** Whether a thing is near enough to one who stands and faces so, and ahead or at the feet. */
export function inHand(
  position: OnFloor,
  facing: OnFloor,
  thing: OnFloor,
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
