// What the end screen says of the treasure of a run. No DOM, so that tests run it in Node.
import { type Sim, treasureOf } from '@mastema/sim';

/** How many treasures a run has, and how many of them have been taken. */
export interface TreasureCount {
  taken: number;
  treasures: number;
}

/** Counts them, into `out` where one is given. */
export function countTreasure(
  sim: Sim,
  out: TreasureCount = { taken: 0, treasures: 0 },
): TreasureCount {
  out.taken = 0;
  out.treasures = 0;
  for (let by = treasureOf(sim, 0); by !== null; by = treasureOf(sim, out.treasures)) {
    if (by !== -1) out.taken += 1;
    out.treasures += 1;
  }
  return out;
}

/**
 * Returns what writes the line, such as "Treasure 2 of 3", or `null` for a run without any. It is
 * asked on every frame that shows the end, and makes a new line only when a count has changed.
 */
export function createTreasureLine(): (sim: Sim) => string | null {
  let line: string | null = null;
  let taken = -1;
  let all = -1;
  const count = { taken: 0, treasures: 0 };
  return (sim) => {
    const { taken: gone, treasures } = countTreasure(sim, count);
    if (gone !== taken || treasures !== all) {
      taken = gone;
      all = treasures;
      line = treasures > 0 ? `Treasure ${String(gone)} of ${String(treasures)}` : null;
    }
    return line;
  };
}
