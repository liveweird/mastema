// The camera shake. Each event adds trauma, which fades with the ticks. The camera moves by the
// square of the trauma, in a direction worked out from the tick, so the same fight shakes the same
// way every time and a paused picture holds still. No engine here.
import type { Feel } from '@mastema/contracts';
import { TICKS_PER_SECOND } from '@mastema/sim';

import { SCREEN_RIGHT, SCREEN_UP } from '../render/camera';

/** A move of the camera, level with the floor, in metres. */
export interface Offset {
  x: number;
  z: number;
}

export interface Shake {
  /** Adds trauma on this tick, up to a total of 1. */
  add(trauma: number, tick: number): void;
  /** The trauma at a time, in ticks. */
  trauma(time: number): number;
  /** Where the camera is moved to at a time, in ticks, written into `out`. Returns `out`. */
  offset(time: number, out: Offset): Offset;
  clear(): void;
}

/** A number from -1 to 1 that looks like chance but goes only by `n` and `salt`. */
function scatter(n: number, salt: number): number {
  let t = (Math.imul(n | 0, 0x9e3779b1) ^ salt) >>> 0;
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (((t ^ (t >>> 14)) >>> 0) / 0xffff_ffff) * 2 - 1;
}

/** A direction on the screen. */
interface Jolt {
  right: number;
  up: number;
}

/** Writes the direction of the `n`th jolt into `out`: a vector of length 1. */
function jolt(n: number, out: Jolt): void {
  const right = scatter(n, 0x5eed);
  const up = scatter(n, 0xca5e);
  const length = Math.sqrt(right * right + up * up);
  out.right = length > 0 ? right / length : 1;
  out.up = length > 0 ? up / length : 0;
}

/**
 * The numbers are read on each use, so that a change of them applies at once, and so is `share`: how
 * much of the move the player has chosen, from 0 to 1.
 */
export function createShake(numbers: Feel['shake'], share: () => number = () => 1): Shake {
  /** The trauma on tick `since`. */
  let level = 0;
  let since = 0;
  const from: Jolt = { right: 1, up: 0 };
  const to: Jolt = { right: 1, up: 0 };
  const trauma = (time: number): number =>
    Math.max(0, level - Math.max(0, time - since) / (numbers.fade * TICKS_PER_SECOND));
  return {
    add: (amount, tick) => {
      level = Math.min(1, trauma(tick) + amount);
      since = tick;
    },
    trauma,
    offset: (time, out) => {
      const now = trauma(time);
      out.x = 0;
      out.z = 0;
      if (now === 0) return out;
      // It goes in a straight line from one jolt to the next.
      const step = (time * numbers.perSecond) / TICKS_PER_SECOND;
      jolt(Math.floor(step), from);
      jolt(Math.floor(step) + 1, to);
      const part = step - Math.floor(step);
      const far = numbers.maxOffset * share() * now * now;
      const right = (from.right * (1 - part) + to.right * part) * far;
      const up = (from.up * (1 - part) + to.up * part) * far;
      out.x = SCREEN_RIGHT.x * right + SCREEN_UP.x * up;
      out.z = SCREEN_RIGHT.z * right + SCREEN_UP.z * up;
      return out;
    },
    clear: () => {
      level = 0;
    },
  };
}
