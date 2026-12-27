// Slowed time: while the player holds an attack to place it, the game runs slower. It lives in the
// loop, as the hit pause does, so the simulation never knows of it. No engine here.
import type { Feel } from '@mastema/contracts';
import { type Action, actionOf, refusalOf } from '@mastema/sim';

import type { Duel } from '../duel';

export type SlowAimNumbers = Feel['slowAim'];

const action: Action = { kind: 'free', phase: null, skill: null };

/**
 * Whether he could strike at once: time slows down for nobody who is busy or would be refused, nor
 * in a run that he has left.
 */
export function isReady(
  { sim, ending }: Pick<Duel, 'sim' | 'ending'>,
  player: number,
  skill: string,
): boolean {
  if (ending?.escaped) return false;
  const { kind } = actionOf(sim, player, action);
  return (kind === 'free' || kind === 'guard') && refusalOf(sim, player, skill) === null;
}

export interface SlowAim {
  /**
   * Lets the time of a frame go by, in seconds of the clock, and returns how much of it the game
   * gets. `placing` is the skill that the player holds a key for, or `null`, and `ready` says whether
   * he could strike with it at once.
   */
  pass(seconds: number, placing: string | null, ready: boolean): number;
  /** Ready again for a new fight. */
  clear(): void;
}

/** `numbers` is read on every frame, so that the debug panel can change it while the game runs. */
export function createSlowAim(numbers: () => SlowAimNumbers): SlowAim {
  /** How far it is slowed, from 0, not at all, to 1. */
  let depth = 0;
  /** How much of the slowed time is used up, in seconds of the clock. */
  let used = 0;
  /** Used up in this hold of the key: it takes a new press, or time would flicker. */
  let spent = false;
  let held: string | null = null;
  return {
    pass: (seconds, placing, ready) => {
      if (!Number.isFinite(seconds) || seconds <= 0) return 0;
      const { speed, most, refill, ease } = numbers();
      if (placing !== held) spent = false;
      held = placing;
      const slows = placing !== null && ready && !spent;
      used = slows ? used + seconds : Math.max(0, used - (seconds * most) / refill);
      if (used >= most) {
        used = most;
        spent = true;
      }
      const step = ease > 0 ? seconds / ease : 1;
      depth = slows ? Math.min(1, depth + step) : Math.max(0, depth - step);
      return seconds * (1 - (1 - speed) * depth);
    },
    clear: () => {
      depth = 0;
      used = 0;
      spent = false;
      held = null;
    },
  };
}
