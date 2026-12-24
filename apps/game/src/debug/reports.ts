// What the browser tests ask of the picture through the debug hook, beyond the simulation. The
// benchmark, which will answer `bench`, is still to be built (docs/milestones/m2.md).
import type { Box } from '@mastema/sim';

/** How much of a character is really drawn, and the mark it leaves. */
export interface ShownCharacter {
  readonly id: number;
  /** From 0 (nothing) to 1 (all). */
  readonly share: number;
  readonly mark: 'heard' | 'remembered' | null;
  /** Where the body is drawn, in metres, or `null` when none of it is. */
  readonly at: { readonly x: number; readonly y: number; readonly z: number } | null;
}

/** The time a frame took, in milliseconds. */
export interface Bench {
  readonly median: number;
  readonly percentile99: number;
}

/** Each answer is `null` while there is nothing yet to tell. */
export interface PictureReports {
  /** The characters, by id. */
  readonly shown: () => readonly ShownCharacter[] | null;
  /** The bounds of everything that casts a shadow. */
  readonly casting: () => readonly Box[] | null;
  /** The last finished measurement. */
  readonly bench: () => Bench | null;
}

export const NOTHING_YET: PictureReports = {
  shown: () => null,
  casting: () => null,
  bench: () => null,
};
