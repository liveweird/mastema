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
      /** Whether the skill's factor on one not alerted to its striker counted. */
      readonly ambush: boolean;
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
  /** It began to fall. */
  | { readonly kind: 'fell'; readonly character: number; readonly at: Point }
  /**
   * It came down. `damage` is the health that the fall took, and `hard` says that it was deeper than
   * the safe depth, also where it takes none: from the dead, and once the fight is over.
   */
  | {
      readonly kind: 'landed';
      readonly character: number;
      readonly damage: number;
      readonly hard: boolean;
      readonly at: Point;
    }
  | {
      readonly kind: 'staggered';
      readonly character: number;
      /** `null` where nobody did it, as with a landing. */
      readonly by: number | null;
      /** For how many ticks after this one. */
      readonly ticks: number;
      readonly at: Point;
    }
  | {
      readonly kind: 'died';
      readonly character: number;
      /** `null` where nobody gave what killed it, as with a fire. */
      readonly by: number | null;
      readonly at: Point;
    }
  | {
      readonly kind: 'refused';
      readonly character: number;
      /** `null` for a dodge; `interact`, `drop`, `throw` and `guard` for what is no skill either. */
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
   * An effect began on it, or began anew. `by` is `null` where nobody gave it, as with a fire.
   * `effect` is its id.
   */
  | {
      readonly kind: 'afflicted';
      readonly character: number;
      readonly by: number | null;
      readonly effect: string;
      readonly at: Point;
    }
  /** An effect ended. */
  | {
      readonly kind: 'relieved';
      readonly character: number;
      readonly effect: string;
      readonly at: Point;
    }
  /** Harm over time took health. */
  | {
      readonly kind: 'hurt';
      readonly character: number;
      readonly effect: string;
      readonly damage: number;
      readonly at: Point;
    }
  /** A channelled skill was broken off. `by` is `null` when its user broke it off itself. */
  | {
      readonly kind: 'interrupted';
      readonly character: number;
      readonly by: number | null;
      readonly skill: string;
      readonly at: Point;
    }
  /** An arrow left the bow. `arrow` is its place among the arrows of the run. */
  | {
      readonly kind: 'loosed';
      readonly character: number;
      readonly skill: string;
      readonly arrow: number;
      readonly at: Point;
    }
  /**
   * An arrow struck stone at `at`. One that meets a body or a guard is told by the kinds of a blow.
   * `by` loosed it, and `broke` says that it cannot be used again.
   */
  | {
      readonly kind: 'struck';
      readonly by: number;
      readonly arrow: number;
      readonly broke: boolean;
      readonly at: Point;
    }
  /** It picked a thing up from the floor, or took a treasure. A `find` is one of the run's finds. */
  | {
      readonly kind: 'took';
      readonly character: number;
      readonly item: 'arrow' | 'torch' | 'treasure' | 'find';
      readonly at: Point;
    }
  /**
   * Its hand opened a door, or shut it, or cut a web (`cut`) or burnt it (`burned`). A blow cuts one
   * too. `door` is the place of its doorway, `at` where it stood, and `noise` how far the work was
   * heard while it lasted, in metres: less for one who sneaked to it.
   */
  | {
      readonly kind: 'opened' | 'shut' | 'cut' | 'burned';
      readonly character: number;
      readonly door: number;
      readonly noise: number;
      readonly at: Point;
    }
  /**
   * A web over a thing is gone, cut by its hand or its blow, or burnt by its torch. `web` is its
   * place among the webs of the run; the rest is as for a web across a way.
   */
  | {
      readonly kind: 'bared';
      readonly web: number;
      readonly burned: boolean;
      readonly character: number;
      readonly noise: number;
      readonly at: Point;
    }
  /**
   * A thing that burns caught fire from the torch in its hand. `thing` is its place among those of
   * the run, and `noise` how far the work was heard.
   */
  | {
      readonly kind: 'ignited';
      readonly character: number;
      readonly thing: number;
      readonly noise: number;
      readonly at: Point;
    }
  /**
   * Its skill put out a thing that burned, which stands whole again. `thing` is its place among those
   * of the run, `at` where the one with the skill stood, and `noise` how far that was heard: as far
   * as the skill is loud.
   */
  | {
      readonly kind: 'putOut';
      readonly character: number;
      readonly thing: number;
      readonly noise: number;
      readonly at: Point;
    }
  /**
   * It drank an item. `item` is its id, and `health` what it gave back, 0 for one that heals nothing.
   * What it gives is told as `afflicted`.
   */
  | {
      readonly kind: 'drank';
      readonly character: number;
      readonly item: string;
      readonly health: number;
      readonly at: Point;
    }
  /**
   * It changed to a weapon, or from it back to its own. `item` is the weapon's id, and `inHand` says
   * whether it holds that now.
   */
  | {
      readonly kind: 'wielded';
      readonly character: number;
      readonly item: string;
      readonly inHand: boolean;
      readonly at: Point;
    }
  /** A flask of oil left its hand and is spent. `item` is its id. */
  | {
      readonly kind: 'threw';
      readonly character: number;
      readonly item: string;
      readonly at: Point;
    }
  /**
   * A flask that it threw has broken. `thing` is the place of its pool among the things that burn,
   * `at` where that lies, and `noise` how far it was heard from there.
   */
  | {
      readonly kind: 'spilt';
      readonly character: number;
      readonly thing: number;
      readonly noise: number;
      readonly at: Point;
    }
  /**
   * Its blow scattered a thing that burned, which is burnt out. `thing` is its place among those of
   * the run, `at` where the one who struck stood, and `noise` how far that was heard: as far as the
   * blow is. Whom it set alight is told as `afflicted`.
   */
  | {
      readonly kind: 'scattered';
      readonly character: number;
      readonly thing: number;
      readonly noise: number;
      readonly at: Point;
    }
  /** It left the run by an exit. `at` is where it stood. */
  | { readonly kind: 'left'; readonly character: number; readonly at: Point }
  /**
   * A wooden door has burnt through and is open for good. `door` is the place of its doorway, `thing`
   * its place among the things that burn, `by` the one who set it alight, or -1 for nobody, and `at`
   * the middle of the doorway. Nobody hears it.
   */
  | {
      readonly kind: 'burntThrough';
      readonly door: number;
      readonly thing: number;
      readonly by: number;
      readonly at: Point;
    }
  /**
   * A barrel or a crate that is burnt has fallen apart: it is solid no more. `thing` is its place
   * among the things that burn and `at` the middle of its foot. Nobody hears it.
   */
  | { readonly kind: 'fellApart'; readonly thing: number; readonly at: Point }
  /** It called its allies. */
  | { readonly kind: 'called'; readonly character: number; readonly at: Point }
  /** It took flight, or turned to fight again. */
  | { readonly kind: 'fled' | 'rallied'; readonly character: number; readonly at: Point }
  /**
   * It lit or put out a light, by its hand or by a skill. `light` is the light's place among the
   * lights of the run, `at` where it stood, and `noise` how far that was heard, in metres: 0 for a
   * skill that is not loud.
   */
  | {
      readonly kind: 'kindled' | 'quenched';
      readonly character: number;
      readonly light: number;
      readonly noise: number;
      readonly at: Point;
    }
  /**
   * Its flint struck sparks, once a second while it strikes a light. `light` is the place among the
   * lights of the run of the one that it strikes at, and `at` where it stood.
   */
  | {
      readonly kind: 'sparked';
      readonly character: number;
      readonly light: number;
      readonly at: Point;
    }
  /**
   * It put the torch in its hand away, or took it into its hand again. `light` is its place among the
   * lights of the run, `stowed` whether it is put away now, and `quenched` whether that put a flame
   * out. Nobody hears it.
   */
  | {
      readonly kind: 'swapped';
      readonly character: number;
      readonly light: number;
      readonly stowed: boolean;
      readonly quenched: boolean;
      readonly at: Point;
    }
  /** A torch left its hand. `light` is its place among the lights of the run. */
  | {
      readonly kind: 'dropped';
      readonly character: number;
      readonly light: number;
      readonly at: Point;
    }
  /**
   * The run is over: no two sides both have someone alive, or in a run with an exit, one has left or
   * nobody of the exit's side lives. `winner` is the side that left or is left, or `null` when the
   * last of both fell on one tick. The player has then lost.
   */
  | { readonly kind: 'ended'; readonly winner: Character['side'] | null };

export type SimEventKind = SimEvent['kind'];
