// What the end screen says of the treasure of a run. No DOM, so that tests run it in Node.
import { type Sim, treasureOf, worthOf } from '@mastema/sim';

import { treasureWords } from './treasure-words';

/** How many treasures a run has, how many of them have been taken, and what those are worth. */
export interface TreasureCount {
  taken: number;
  treasures: number;
  worth: number;
}

/** Counts them, into `out` where one is given. */
export function countTreasure(
  sim: Sim,
  out: TreasureCount = { taken: 0, treasures: 0, worth: 0 },
): TreasureCount {
  out.taken = 0;
  out.treasures = 0;
  out.worth = 0;
  for (let by = treasureOf(sim, 0); by !== null; by = treasureOf(sim, out.treasures)) {
    if (by !== -1) {
      out.taken += 1;
      out.worth += worthOf(sim, out.treasures) ?? 0;
    }
    out.treasures += 1;
  }
  return out;
}

/**
 * Returns what writes the line of `treasureWords`, or `null` for a run without any. It is asked on
 * every frame that shows the end, and makes a new line only when a count has changed.
 */
export function createTreasureLine(): (sim: Sim) => string | null {
  let line: string | null = null;
  const said: TreasureCount = { taken: -1, treasures: -1, worth: -1 };
  const count: TreasureCount = { taken: 0, treasures: 0, worth: 0 };
  return (sim) => {
    const { taken, treasures, worth } = countTreasure(sim, count);
    if (taken !== said.taken || treasures !== said.treasures || worth !== said.worth) {
      said.taken = taken;
      said.treasures = treasures;
      said.worth = worth;
      line = treasures > 0 ? treasureWords(count) : null;
    }
    return line;
  };
}
