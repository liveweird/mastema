// What the cursor is on, of the things that a skill aims at, and the place that it then aims at. The
// camera looks down on the floor, so a cursor on a thing that stands over it points behind that
// thing. Flames for a skill that quenches, so far. No engine here, so that tests run it in Node.
import { canQuench, type Point, type Sim, type SimLight } from '@mastema/sim';

import { entry, FEEL, SKILLS } from '../content';
import { CAMERA_FOV, type CameraView } from '../render/camera';
import { type Spot, spotOf } from './aim';

/**
 * Writes into `out` where `skill` aims for one whose feet are at `from` while the cursor is at `spot`
 * on a thing that it aims at. Returns false, and leaves `out` as it was, when the cursor is on none.
 */
export type AimAtThing = (
  skill: string,
  spot: Spot,
  from: Point,
  out: { x: number; z: number },
) => boolean;

export interface ThingAimOptions {
  /** The run. A restart replaces it, so it is asked each time. */
  readonly running: () => Sim;
  /** The id of the player's character. */
  readonly player: number;
  /** Where the camera stands, and the shape of the picture: its width by its height. */
  readonly view: CameraView;
  readonly aspect: number;
  /** Whether anything of what is at the light in this place is drawn. */
  readonly drawn: (light: number) => boolean;
}

export function createThingAim({
  running,
  player,
  view,
  aspect,
  drawn,
}: ThingAimOptions): AimAtThing {
  const seen: Spot = { u: 0, v: 0 };
  const eyes = { x: 0, y: 0, z: 0 };

  /**
   * How far the cursor is from where a point is seen, as a share of the height of the picture, and
   * Infinity for a point that the picture does not hold.
   */
  const farOnScreen = (spot: Spot, point: Point): number => {
    if (!spotOf(view, CAMERA_FOV, aspect, point, seen)) return Infinity;
    if (seen.u < 0 || seen.u > 1 || seen.v < 0 || seen.v > 1) return Infinity;
    const x = (seen.u - spot.u) * aspect;
    const y = seen.v - spot.v;
    return Math.sqrt(x * x + y * y);
  };

  return (skill, spot, from, out) => {
    if (!SKILLS[skill]?.quenches) return false;
    const sim = running();
    const stats = sim.characters[player]?.stats;
    if (!stats) return false;
    eyes.x = from.x;
    eyes.y = from.y + stats.eyeHeight;
    eyes.z = from.z;
    let found: SimLight | undefined;
    // Read where it is used: the debug panel changes it while the game runs.
    let nearest = entry(FEEL, 'standard').aim.near;
    for (let i = 0; i < sim.lights.length; i++) {
      const light = sim.lights[i];
      // How far off it is has no say: the skill's range pulls the circle in.
      if (!light || !canQuench(sim, i, from.y)) continue;
      const far = farOnScreen(spot, light.position);
      // He learns nothing of a flame that he is not shown: one that is cut, or behind a wall.
      if (far > nearest || !drawn(i) || !sim.world.lineOfSight(eyes, light.position)) continue;
      found = light;
      nearest = far;
    }
    if (!found) return false;
    out.x = found.position.x;
    out.z = found.position.z;
    return true;
  };
}
