// The treasure of a run (docs/design/combat.md#treasure): where each stands, what it is worth, and
// who has taken it. Nothing reads the worth: it is only carried. A treasure is only there or gone:
// nothing is in its way and nobody senses it. The hand does the taking (`combat/hand.ts`).
import type { RoomTreasure } from '@mastema/contracts';

import { copyOf } from './characters';
import type { RunningSim, Sim } from './sim';
import { CLEARANCE, type Point } from './world-query';

export interface Treasures {
  readonly places: readonly RoomTreasure[];
  /** For each, the id of the one who took it, or -1 while it is there. Plain data, for the hash. */
  readonly takenBy: number[];
}

/** The treasure of a new run, or `null` for one without, which hashes nothing of it. */
export function createTreasures(places: readonly RoomTreasure[] | undefined): Treasures | null {
  if (!places || places.length === 0) return null;
  return { places: copyOf(places), takenBy: places.map(() => -1) };
}

/** Who has taken a treasure of the run, -1 while it is there, or `null` where there is no such one. */
export const treasureOf = (sim: Sim, treasure: number): number | null =>
  (sim as RunningSim).treasures?.takenBy[treasure] ?? null;

/** What a treasure of the run is worth, or `null` where there is no such one. */
export const worthOf = (sim: Sim, treasure: number): number | null =>
  (sim as RunningSim).treasures?.places[treasure]?.worth ?? null;

/**
 * Writes into `out` where the hand gets at a thing that stands on a floor, as a treasure or a find:
 * just over where it stands, for a line from the eyes to the top of its floor could end in the stone.
 */
export function handleOnFloor(
  { position }: { readonly position: Point },
  out: { x: number; y: number; z: number },
): Point {
  out.x = position.x;
  out.y = position.y + CLEARANCE;
  out.z = position.z;
  return out;
}
