// The benchmark (`bench=1`): how long a frame takes, over 10 s after a warm-up of 3 s, as ADR 0001
// measured it, and the walk that moves the Warrior meanwhile. Copied from the frozen
// `spikes/light-room/src/measure.ts`. No DOM and no engine, so that tests run it in Node.
import type { Command } from '@mastema/sim';

import type { Bench } from './reports';

export const WARM_UP_SECONDS = 3;
export const MEASURED_SECONDS = 10;

/** Room for the frames of the measured time at up to 2,000 a second. */
const MOST_FRAMES = MEASURED_SECONDS * 2000;
/** More frames than the GPU ever has waiting. */
const IN_FLIGHT = 64;

/** The value below which `share` of an ascending list lies; 0 for an empty one. */
export function percentile(sorted: ArrayLike<number>, share: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0;
}

const round = (value: number): number => Math.round(value * 100) / 100;

export interface RecorderOptions {
  /** In milliseconds. */
  readonly now: () => number;
  /** Resolves when the GPU has finished all the work sent so far. */
  readonly finished: () => Promise<void>;
  /** Told the result, once. */
  readonly done: (result: Bench) => void;
}

export interface Recorder {
  /** Call right after each frame is sent to the GPU. */
  readonly frame: () => void;
  /** The tab was hidden, so the browser may have held frames back: the result counts for nothing. */
  readonly hidden: () => void;
}

/**
 * Records the time between frames, and which of them the GPU finished. Every frame is watched, those
 * of the warm-up too, so that working off an early backlog still counts as finished work. The sum of
 * the engine's pass times is of no use on Apple GPUs, for passes overlap there (ADR 0001).
 */
export function createRecorder({ now, finished, done }: RecorderOptions): Recorder {
  // Made once: what runs every frame allocates nothing of its own.
  const times = new Float64Array(MOST_FRAMES);
  const lags = new Float64Array(MOST_FRAMES);
  const sent = new Float64Array(IN_FLIGHT);
  let timed = 0;
  let lagged = 0;
  let submitted = 0;
  let completed = 0;
  let total = 0;
  let started: number | null = null;
  let previous = 0;
  let measuring = false;
  let over = false;
  let valid = true;

  // The GPU finishes frames in the order they were sent.
  const gpuDone = (): void => {
    const at = sent[completed++ % IN_FLIGHT] ?? 0;
    if (measuring && lagged < MOST_FRAMES) lags[lagged++] = now() - at;
  };

  const report = (): void => {
    const sorted = times.slice(0, timed).sort();
    const lagSorted = lags.slice(0, lagged).sort();
    done({
      frames: timed,
      median: round(percentile(sorted, 0.5)),
      percentile99: round(percentile(sorted, 0.99)),
      worst: round(percentile(sorted, 1)),
      finishedPerSecond: total > 0 ? round((lagged / total) * 1000) : 0,
      lagPercentile99: round(percentile(lagSorted, 0.99)),
      valid,
    });
  };

  return {
    frame: () => {
      if (over) return;
      const at = now();
      sent[submitted++ % IN_FLIGHT] = at;
      void finished().then(gpuDone);
      if (started === null) started = at;
      const elapsed = (at - started) / 1000;
      // Only what began after the warm-up: a slow frame of the start must not reach into the result.
      if (measuring && timed < MOST_FRAMES) {
        times[timed++] = at - previous;
        total += at - previous;
      }
      previous = at;
      measuring = elapsed >= WARM_UP_SECONDS;
      if (elapsed < WARM_UP_SECONDS + MEASURED_SECONDS) return;
      over = true;
      measuring = false;
      report();
    },
    hidden: () => {
      valid = false;
    },
  };
}

/** The result in one line. */
export function lineOf(result: Bench): string {
  const { median, percentile99, worst, finishedPerSecond, lagPercentile99, valid } = result;
  return (
    (valid ? '' : 'INVALID: the tab was hidden. ') +
    `median ${String(median)} ms, 99th percentile ${String(percentile99)} ms, ` +
    `worst ${String(worst)} ms; GPU finished ${String(finishedPerSecond)} frames a second, ` +
    `99th percentile ${String(lagPercentile99)} ms after they were sent`
  );
}

/** The sides of the walk's square: ahead, and round to where he started. */
const SIDES = [
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 0],
] as const;
/** For how long each is walked, in ticks: 4.5 m at the Warrior's walk. */
const LEG = 90;

/**
 * What the walk tells the Warrior before the step from `tick`: a new direction at the start of each
 * side, else nothing. He keeps moving, about the place where he started. No room has a carried light
 * yet, so no light moves with him (owed: docs/milestones/m2.md, slice 5).
 */
export function walkAt(character: number, tick: number): Command | null {
  if (tick % LEG !== 0) return null;
  const [x, z] = SIDES[(tick / LEG) % SIDES.length] ?? SIDES[0];
  return { kind: 'move', character, x, z, pace: 'walk' };
}
