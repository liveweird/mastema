// What happened in a tick, for the picture, the sound and the tests to read.
import type { Character } from '@mastema/contracts';

import type { Refusal } from './combat';
import type { Stage } from './senses';
import type { Point } from './world-query';

/**
 * One thing that happened. `character` is the id of the one it happened to, `by` of the one who did
 * it, and `at` where the first of them stood. The kinds are those that content/feel answers.
 *
 * A blow ends in one of `hit`, `blocked`, `parried` and `guardBroken`, or in none when it passes
 * through a dodge. `dodged` says that a dodge began.
 */
export type SimEvent =
  | {
      readonly kind: 'skillStarted' | 'committed' | 'feinted';
      readonly character: number;
      readonly skill: string;
      readonly at: Point;
    }
  | {
      readonly kind: 'hit';
      readonly character: number;
      readonly by: number;
      readonly skill: string;
      /** The health it took. */
      readonly damage: number;
      /** Whether it came from behind. */
      readonly rear: boolean;
      readonly at: Point;
    }
  | {
      readonly kind: 'blocked';
      readonly character: number;
      readonly by: number;
      readonly skill: string;
      /** The energy it took. */
      readonly energy: number;
      readonly at: Point;
    }
  | {
      readonly kind: 'parried' | 'guardBroken';
      readonly character: number;
      readonly by: number;
      readonly skill: string;
      readonly at: Point;
    }
  | { readonly kind: 'dodged'; readonly character: number; readonly at: Point }
  | {
      readonly kind: 'staggered';
      readonly character: number;
      readonly by: number;
      /** For how many ticks after this one. */
      readonly ticks: number;
      readonly at: Point;
    }
  | { readonly kind: 'died'; readonly character: number; readonly by: number; readonly at: Point }
  | {
      readonly kind: 'refused';
      readonly character: number;
      /** `null` for a dodge. */
      readonly skill: string | null;
      readonly reason: Refusal;
      readonly at: Point;
    }
  | {
      readonly kind: 'noticed';
      /** The observer. */
      readonly character: number;
      readonly other: number;
      readonly stage: Stage;
    }
  /**
   * The fight is over: no two sides both have someone alive. `winner` is the side that is left, or
   * `null` when the last of both fell on one tick. The player has then lost.
   */
  | { readonly kind: 'ended'; readonly winner: Character['side'] | null };

export type SimEventKind = SimEvent['kind'];
