// What the end screen says of the treasure of a run. No DOM, so that tests run it in Node.
import { type Sim, treasureOf } from '@mastema/sim';

/**
 * Returns what writes the line, such as "Treasure 2 of 3", or `null` for a run without any. It is
 * asked on every frame that shows the end, and makes a new line only when a count has changed.
 */
export function createTreasureLine(): (sim: Sim) => string | null {
  let line: string | null = null;
  let taken = -1;
  let all = -1;
  return (sim) => {
    let gone = 0;
    let count = 0;
    for (let by = treasureOf(sim, 0); by !== null; by = treasureOf(sim, count)) {
      if (by !== -1) gone += 1;
      count += 1;
    }
    if (gone !== taken || count !== all) {
      taken = gone;
      all = count;
      line = count > 0 ? `Treasure ${String(gone)} of ${String(count)}` : null;
    }
    return line;
  };
}
