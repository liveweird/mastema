// How the simulation keeps up with time. No engine here, so that tests run it in Node.
import { type Sim, step, TICKS_PER_SECOND } from '@mastema/sim';

/** No frame runs more ticks than this, so a slow machine falls behind rather than freezes. */
export const MAX_TICKS_PER_FRAME = 5;

/** In ticks. Adding up frame times must not leave a tick short by a rounding error. */
const ROUNDING = 1e-6;

/**
 * Turns the time of each frame, in seconds, into the whole ticks to run. A part of a tick is
 * carried over. Ticks beyond the most that a frame may run are dropped.
 */
export function createAccumulator(): (seconds: number) => number {
  let owed = 0;
  return (seconds) => {
    if (!Number.isFinite(seconds) || seconds <= 0) return 0;
    owed += seconds * TICKS_PER_SECOND;
    const due = Math.floor(owed + ROUNDING);
    owed -= due;
    return Math.min(due, MAX_TICKS_PER_FRAME);
  };
}

/** What to do before each frame: run the ticks that are due, then bring the picture up to them. */
export function createUpdate(sim: Sim, follow: () => void): (seconds: number) => void {
  const ticksDue = createAccumulator();
  return (seconds) => {
    const ticks = ticksDue(seconds);
    for (let i = 0; i < ticks; i++) step(sim);
    follow();
  };
}

/** Steps the simulation to exactly `tick`. A run only goes forward, so an earlier tick throws. */
export function stepTo(sim: Sim, tick: number): void {
  if (!Number.isSafeInteger(tick) || tick < 0) {
    throw new Error(`A tick is a whole number from 0, not ${String(tick)}`);
  }
  if (tick < sim.tick) {
    throw new Error(
      `A run only goes forward: it is at tick ${String(sim.tick)}, and tick ${String(tick)} is past`,
    );
  }
  while (sim.tick < tick) step(sim);
}
