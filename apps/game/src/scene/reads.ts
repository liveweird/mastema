// What a room is drawn by, where it is not the run that says. No engine and no DOM.
import type { burnableOf, doorOf, flaskOf, webOf } from '@mastema/sim';

/**
 * How the picture reads what it draws in a state (room.ts). The game passes none: only the model
 * browser does (models/states.ts).
 */
export interface Reads {
  readonly burnableOf?: typeof burnableOf;
  readonly flaskOf?: typeof flaskOf;
  /** Of the doors and of the webs across ways. */
  readonly doorOf?: typeof doorOf;
  readonly webOf?: typeof webOf;
}
