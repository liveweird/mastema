// What the browser tests ask of the picture through the debug hook, beyond the simulation. The
// parts of the picture that will answer are still to be built (docs/milestones/m2.md): the limited
// view, the shadows of the boxes and the benchmark.
import type { Box } from '@mastema/sim';

/** How much of a character is really drawn, and the mark it leaves. */
export interface ShownCharacter {
  readonly id: number;
  /** From 0 (nothing) to 1 (all). */
  readonly share: number;
  readonly mark: 'heard' | 'remembered' | null;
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
  /** The boxes that cast the shadows of the room. */
  readonly casting: () => readonly Box[] | null;
  /** The last finished measurement. */
  readonly bench: () => Bench | null;
}

export const NOTHING_YET: PictureReports = {
  shown: () => null,
  casting: () => null,
  bench: () => null,
};
