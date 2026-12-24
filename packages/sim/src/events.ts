// What happened in a tick, for the picture, the sound and the tests to read.
import type { Stage } from './senses';

/**
 * One thing that happened. `character` is the id of the one it happened to, `by` of the one who did
 * it. The kinds are those that content/feel answers.
 */
export type SimEvent =
  | {
      readonly kind: 'skillStarted' | 'committed' | 'feinted';
      readonly character: number;
      readonly skill: string;
    }
  | {
      readonly kind: 'hit';
      readonly character: number;
      readonly by: number;
      readonly skill: string;
      /** The health it took. */
      readonly damage: number;
    }
  | {
      readonly kind: 'blocked' | 'parried' | 'guardBroken';
      readonly character: number;
      readonly by: number;
      readonly skill: string;
    }
  | { readonly kind: 'dodged' | 'staggered' | 'died'; readonly character: number }
  | {
      readonly kind: 'refused';
      readonly character: number;
      /** `null` for a dodge. */
      readonly skill: string | null;
    }
  | {
      readonly kind: 'noticed';
      /** The observer. */
      readonly character: number;
      readonly other: number;
      readonly stage: Stage;
    }
  /** The fight is over: one side has nobody left alive. */
  | { readonly kind: 'ended' };

export type SimEventKind = SimEvent['kind'];
