// Hit pause: the game holds still for a moment. It lives in the loop, which runs no tick while it
// holds and loses none, so the simulation never knows of it. No engine here.

/** In seconds. Adding up frame times must not leave a sliver of a hold. */
const ROUNDING = 1e-9;

export interface HitPause {
  /** Holds for this many seconds from now. Of several holds the longest counts: they do not add up. */
  hold(seconds: number): void;
  /** Whether it holds now. */
  held(): boolean;
  /** Lets the time of a frame go by, and returns what is left of it for the run, in seconds. */
  pass(seconds: number): number;
  clear(): void;
}

export function createHitPause(): HitPause {
  let left = 0;
  return {
    hold: (seconds) => {
      if (seconds > left) left = seconds;
    },
    held: () => left > 0,
    pass: (seconds) => {
      if (!Number.isFinite(seconds) || seconds <= 0) return 0;
      if (left - seconds > ROUNDING) {
        left -= seconds;
        return 0;
      }
      const rest = Math.max(0, seconds - left);
      left = 0;
      return rest;
    },
    clear: () => {
      left = 0;
    },
  };
}
