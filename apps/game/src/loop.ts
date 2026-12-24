// How the simulation keeps up with time. No engine here, so that tests run it in Node.
import { type Sim, step, TICKS_PER_SECOND } from '@mastema/sim';

/** No frame runs more ticks than this, so a slow machine falls behind rather than freezes. */
export const MAX_TICKS_PER_FRAME = 5;

/** In ticks. Adding up frame times must not leave a tick short by a rounding error. */
const ROUNDING = 1e-6;

/** Turns the time of each frame into whole ticks, and keeps what is left over. */
export interface Accumulator {
  /** The whole ticks to run for a frame of this many seconds. */
  (seconds: number): number;
  /** The part of a tick left over, from 0 to below 1. */
  readonly left: () => number;
}

/**
 * A part of a tick is carried over. Ticks beyond the most that a frame may run are dropped.
 */
export function createAccumulator(): Accumulator {
  let owed = 0;
  const due = (seconds: number): number => {
    if (!Number.isFinite(seconds) || seconds <= 0) return 0;
    owed += seconds * TICKS_PER_SECOND;
    const ticks = Math.floor(owed + ROUNDING);
    // The rounding may have taken a hair more than was there.
    owed = Math.max(0, owed - ticks);
    return Math.min(ticks, MAX_TICKS_PER_FRAME);
  };
  return Object.assign(due, { left: () => owed });
}

/**
 * What to do before each frame: run the ticks that are due, then draw, with the part of a tick
 * left over, so that the picture can stand between the last two ticks.
 */
export function createUpdate(
  tick: () => void,
  draw: (part: number) => void,
): (seconds: number) => void {
  const ticksDue = createAccumulator();
  return (seconds) => {
    const ticks = ticksDue(seconds);
    for (let i = 0; i < ticks; i++) tick();
    draw(ticksDue.left());
  };
}

/**
 * Moves the run on to exactly `tick`, one `once` at a time. A run only goes forward, so an earlier
 * tick throws.
 */
export function stepTo(
  sim: Sim,
  tick: number,
  once: () => void = () => {
    step(sim);
  },
): void {
  if (!Number.isSafeInteger(tick) || tick < 0) {
    throw new Error(`A tick is a whole number from 0, not ${String(tick)}`);
  }
  if (tick < sim.tick) {
    throw new Error(
      `A run only goes forward: it is at tick ${String(sim.tick)}, and tick ${String(tick)} is past`,
    );
  }
  while (sim.tick < tick) once();
}
