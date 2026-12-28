// What each quality of the settings leaves out of the picture, and the side of its shadow texture.
// The costs are in docs/adr/0007. Nothing that the rules of play or fairness need is on a list, nor
// a saving, which changes no picture (test/quality.test.ts).
import type { Settings } from '@mastema/contracts';

import type { Switch } from '../debug/picture';

export interface Quality {
  /** As `off=` of the address names them. */
  readonly off: readonly Switch[];
  /** As `atlas=` of the address, or `null` for that of the atmosphere. */
  readonly atlas: number | null;
}

// Medium and low are first guesses, until the user has measured the frame times in his Chrome.
export const QUALITY: Readonly<Record<Settings['quality'], Quality>> = {
  high: { off: [], atlas: null },
  // What covers the whole screen and matters least to how the room reads.
  medium: { off: ['occlusion', 'soft'], atlas: 2048 },
  // And what else covers it. `fire-colour` stays: without it every flame is white, and its cost in
  // time cannot be told from the noise.
  low: { off: ['occlusion', 'soft', 'fog', 'bloom'], atlas: 1024 },
};
