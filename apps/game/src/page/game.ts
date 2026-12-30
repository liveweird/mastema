// What the page gets of a game that it has started: all that is attached to it from here on needs no
// more of boot.ts.
import type { Settings } from '@mastema/contracts';

import type { Duel } from '../duel';
import type { CameraView } from '../render/camera';

/** The settings that a running game takes at once. The others wait for the next page. */
export type Live = Partial<Pick<Settings, 'loudness' | 'shake' | 'zoom' | 'readout'>>;

export interface Game {
  readonly duel: Duel;
  /** Call when a halt begins or ends: the keys, the sounds and the picture follow it. */
  readonly followHalt: () => void;
  /** Takes each setting that `live` names, at once. What it does not name stays as the address has it. */
  readonly apply: (live: Live) => void;
  /** Tells whether the sound is off (`M`): at once, and at each change. */
  readonly whenMuted: (told: (off: boolean) => void) => void;
  /** Starts the run anew, whether or not it has ended. */
  readonly again: () => void;
  /** Resolves as the fight begins; paused at once, with the first frame still to come. */
  readonly begun: Promise<void>;
  /** Leaves out what lies in the picture for the player to read: the marks. Not before `begun`. */
  readonly bare: (on: boolean) => void;
  /** The camera of the picture. Not before `begun` either. */
  readonly camera: HeldCamera;
}

export interface HeldCamera {
  /** Where it stands now. The same object for good. */
  readonly view: CameraView;
  /**
   * Has it stand here while the run is halted, and draws the picture anew. Call it at each change of
   * what it is given. `null` gives it back to the run.
   */
  readonly hold: (view: CameraView | null) => void;
}
