// How the simulation keeps up with time. No engine here, so that tests run it in Node.
import { type Sim, step, TICKS_PER_SECOND } from '@mastema/sim';

import { createHitPause, type HitPause } from './feel/hit-pause';

/** No frame runs more ticks than this, so a slow machine falls behind rather than freezes. */
export const MAX_TICKS_PER_FRAME = 5;

/** In ticks. Adding up frame times must not leave a tick short by a rounding error. */
const ROUNDING = 1e-6;

/** Turns the time of each frame into whole ticks, and keeps what is left over. */
export interface Accumulator {
  /** The whole ticks to run for a frame of this many seconds. */
  (seconds: number): number;
  /** The part of a tick left over, from 0 to below 1, plus whatever was put back. */
  readonly left: () => number;
  /** Ticks that were due and have not run: they are due again. */
  readonly putBack: (ticks: number) => void;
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
  return Object.assign(due, {
    left: () => owed,
    putBack: (ticks: number) => {
      owed += ticks;
    },
  });
}

/**
 * What to do before each frame: run the ticks that are due, then draw, with the part of a tick
 * left over, so that the picture can stand between the last two ticks. While `pause` holds, no tick
 * runs and none is lost. `slowed` gives how much of the time that it leaves the game gets.
 */
export function createUpdate(
  tick: () => void,
  draw: (part: number) => void,
  pause: HitPause = createHitPause(),
  slowed: (seconds: number) => number = (seconds) => seconds,
): (seconds: number) => void {
  const ticksDue = createAccumulator();
  return (seconds) => {
    let ticks = ticksDue(slowed(pause.pass(seconds)));
    // A tick may ask for a hold, and then those after it wait.
    for (; ticks > 0 && !pause.held(); ticks--) tick();
    ticksDue.putBack(ticks);
    draw(Math.min(1, ticksDue.left()));
  };
}

/** A run that stands still at first. */
export interface Start {
  /** What to do before each frame, instead of the update that it was made from. */
  readonly update: (seconds: number) => void;
  /** Lets the run begin. */
  readonly begin: () => void;
}

/**
 * Holds a run at its first tick, drawn anew for each frame, until it is told to begin. The first
 * frames take long, and a fight that had begun would stand still in the middle of them. The same
 * holds it where it is for as long as it is `halted`, begun or not.
 */
export function createStart(
  update: (seconds: number) => void,
  halted: () => boolean = () => false,
): Start {
  let begun = false;
  return {
    // No time passes, so none is owed after, and what goes by the seconds stands still too.
    update: (seconds) => {
      update(begun && !halted() ? seconds : 0);
    },
    begin: () => {
      begun = true;
    },
  };
}

/** Whether the engine draws of itself. */
export interface AutoDraw {
  /** All that the picture needs is built: from now on it may draw of itself. */
  readonly built: () => void;
  /** Call when a halt begins or ends. */
  readonly follow: () => void;
}

/**
 * A picture draws of itself once it is built, unless the game is paused or halted. What is drawn
 * during the build would undo it. As a halt begins it is drawn once more, to stand behind the menu.
 */
export function createAutoDraw(
  screen: { autoRender: boolean; renderNextFrame: boolean },
  paused: boolean,
  halted: () => boolean,
): AutoDraw {
  let ready = false;
  const follow = (): void => {
    screen.autoRender = ready && !paused && !halted();
    if (ready && halted()) screen.renderNextFrame = true;
  };
  follow();
  return {
    built: () => {
      ready = true;
      follow();
    },
    follow,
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
