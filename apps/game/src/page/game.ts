// What the page gets of a game that it has started: all that is attached to it from here on needs no
// more of boot.ts.
import type { Settings } from '@mastema/contracts';

import type { Duel } from '../duel';

/** The settings that a running game takes at once. The others wait for the next page. */
export type Live = Partial<Pick<Settings, 'loudness' | 'shake' | 'readout'>>;

export interface Game {
  readonly duel: Duel;
  /** Call when a halt begins or ends: the keys, the sounds and the picture follow it. */
  readonly followHalt: () => void;
  /** Takes each setting that `live` names, at once. What it does not name stays as the address has it. */
  readonly apply: (live: Live) => void;
  /** Starts the run anew, whether or not it has ended. */
  readonly again: () => void;
  /** Resolves as the fight begins; paused at once, with the first frame still to come. */
  readonly begun: Promise<void>;
}
