// The area that the player is placing: where the skill whose key he holds would strike, were he turned
// to the cursor. The simulation works the area out, as for a blow; of a line it gives where it starts
// and which way it lies. No engine here.
import type { Skill } from '@mastema/contracts';
import { type Area, areaOf, type Point } from '@mastema/sim';

import type { Duel, Pose } from '../../duel';

/** What the player is about to do, by his keys and his cursor. */
export interface Placing {
  /** The skill that he places, or `null`. */
  readonly skill: () => string | null;
  /** Writes the point that he aims at from where he stands. False while his cursor points nowhere. */
  readonly at: (from: Point, out: { x: number; z: number }) => boolean;
}

/** Whether the player places a skill before he strikes: one that goes by where he aims. */
export function isPlaced({ aim }: Skill): boolean {
  return aim.kind === 'cone' || aim.kind === 'line' || (aim.kind === 'circle' && aim.range > 0);
}

/** Where the player aims while he places: nowhere, or a point of the floor. */
export interface PlacingAim {
  aiming: boolean;
  readonly aim: { x: number; z: number };
}

export const createPlacingAim = (): PlacingAim => ({ aiming: false, aim: { x: 0, z: 0 } });

/**
 * Returns a function that gives the area of a skill of a character, `part` into the next tick. It
 * leaves in `intent` where the character aims, for whatever else goes by it.
 */
export function createPlacingArea(
  duel: Pick<Duel, 'poseBetween'>,
  at: Placing['at'],
  intent: PlacingAim = createPlacingAim(),
): (id: number, skill: Skill, part: number, out: Area) => Area {
  const pose: Pose = { x: 0, y: 0, z: 0, facingX: 1, facingZ: 0 };
  const facing = { x: 1, z: 0 };
  const striker = { position: pose, facing, intent };
  return (id, skill, part, out) => {
    duel.poseBetween(id, part, pose);
    facing.x = pose.facingX;
    facing.z = pose.facingZ;
    intent.aiming = at(pose, intent.aim);
    if (intent.aiming) {
      const x = intent.aim.x - pose.x;
      const z = intent.aim.z - pose.z;
      const far = Math.hypot(x, z);
      if (far > 0) {
        facing.x = x / far;
        facing.z = z / far;
      }
    }
    return areaOf(striker, skill, out);
  };
}
