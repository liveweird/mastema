// Whether the player hears a sound, how loud and from which side. It goes by the rule of the
// simulation (docs/design/senses.md): a noise carries its reach times the hearing of the listener.
// No engine here.
import type { Feel } from '@mastema/contracts';
import { type IWorldQuery, type Point, soundDistance } from '@mastema/sim';

import type { Placed } from '../audio/engine';
import { SCREEN_RIGHT } from '../render/camera';

/** The one who listens: the player's character. */
export interface Ears {
  readonly position: Point;
  readonly hearing: number;
}

export interface Source {
  /** Where the sound comes from. */
  readonly from: Point;
  /** How far it carries, in metres. */
  readonly reach: number;
  /** What the listener does, or what is done to him, is always heard. */
  readonly own: boolean;
}

export function placeSound(
  world: IWorldQuery,
  { position, hearing }: Ears,
  { from, reach, own }: Source,
  { fullWithin, panWidth, panMost }: Feel['sound'],
): Placed | null {
  const far = soundDistance(world, from, position);
  if (!own && !(reach > 0 && reach * hearing >= far)) return null;
  const aside = (from.x - position.x) * SCREEN_RIGHT.x + (from.z - position.z) * SCREEN_RIGHT.z;
  return {
    gain: fullWithin / Math.max(fullWithin, far),
    pan: Math.max(-1, Math.min(1, aside / panWidth)) * panMost,
  };
}
