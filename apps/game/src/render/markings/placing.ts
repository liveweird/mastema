// The area that the player is placing: where the skill whose key he holds would strike, were he turned
// to the cursor, or where the flask of oil would come down, were he to let go now. The simulation works
// both out, as for a blow and for a throw; of a line it gives where it starts and which way it lies.
// No engine here.
import type { Skill } from '@mastema/contracts';
import { type Area, areaOf, foreseeFlask, type Point } from '@mastema/sim';

import type { Duel, Pose } from '../../duel';

/** What the player is about to do, by his keys and his cursor. */
export interface Placing {
  /** The skill that he places, the id of the flask that he aims, or `null`. */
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

/**
 * Returns a function that gives the circle, `radius` metres wide each way, where the flask of the
 * item `item` would come down that a character threw now: the simulation's answer, which stops where
 * the throw would. With no cursor it goes as the throw does, at what he last aimed at.
 */
export function createLandingArea(
  duel: Pick<Duel, 'sim'>,
  at: Placing['at'],
): (id: number, item: string, radius: number, out: Area) => Area {
  const aim = { x: 0, z: 0 };
  const lies = { x: 0, y: 0, z: 0 };
  return (id, item, radius, out) => {
    const him = duel.sim.characters[id];
    if (!him) throw new Error(`There is no character ${String(id)}`);
    const { intent, position } = him;
    // From where he stands, as the command will say it.
    let wanted: { readonly x: number; readonly z: number } | null = null;
    if (at(position, aim)) wanted = aim;
    else if (intent.aiming) wanted = intent.aim;
    foreseeFlask(duel.sim, id, item, wanted, lies);
    out.kind = 'circle';
    out.x = lies.x;
    out.y = lies.y;
    out.z = lies.z;
    out.dirX = 1;
    out.dirZ = 0;
    out.radius = radius;
    out.arc = 360;
    return out;
  };
}
