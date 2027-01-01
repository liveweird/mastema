// What the cursor is on, of the things that a skill aims at, and the place that it then aims at. The
// camera looks down on the floor, so a cursor on a thing that stands over it points behind that
// thing. A flame for a skill that quenches, of a light or of a thing that burns, and the figure of an
// enemy for a skill that looses a shot or has a target. No engine here, so that tests run it in Node.
import type { Skill } from '@mastema/contracts';
import {
  burnableOf,
  type BurnableState,
  canQuench,
  canQuenchThing,
  type Point,
  type Sim,
  type SimCharacter,
} from '@mastema/sim';

import { entry, FEEL, SKILLS } from '../content';
import { CAMERA_FOV, type CameraView } from '../render/camera';
import { flameRise, type Rise } from '../scene/drawn-stone';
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
  /** The same of the thing that burns in this place. */
  readonly drawnThing: (thing: number) => boolean;
  /** How much higher a thing is drawn that rests in stone that is only drawn. */
  readonly rise: Rise;
  /** Whether a character is drawn as it is now: not from memory, and not left out. */
  readonly shown: (character: number) => boolean;
}

/** Whether a skill aims at a figure: it looses a shot, or picks its target. */
const aimsAtFigures = ({ ammunition, aim }: Skill): boolean =>
  ammunition !== null || aim.kind === 'target';

export function createThingAim({
  running,
  player,
  view,
  aspect,
  drawn,
  drawnThing,
  rise,
  shown,
}: ThingAimOptions): AimAtThing {
  const seen: Spot = { u: 0, v: 0 };
  const top: Spot = { u: 0, v: 0 };
  const nearest: Spot = { u: 0, v: 0 };
  const flame = { x: 0, y: 0, z: 0 };
  const eyes = { x: 0, y: 0, z: 0 };
  const head = { x: 0, y: 0, z: 0 };
  const middle = { x: 0, y: 0, z: 0 };
  /** How a thing that burns stands, written into again for each, so that a frame makes nothing. */
  const burnable: BurnableState = {
    kind: '',
    flame: { x: 0, y: 0, z: 0 },
    stage: 'whole',
    since: 0,
    fuel: 0,
    burned: 0,
    light: -1,
    warmth: 0,
    from: null,
  };

  /**
   * How far the cursor is from a spot, as a share of the height of the picture, and Infinity for a
   * spot that the picture does not hold.
   */
  const farFrom = (spot: Spot, at: Spot): number => {
    if (at.u < 0 || at.u > 1 || at.v < 0 || at.v > 1) return Infinity;
    const x = (at.u - spot.u) * aspect;
    const y = at.v - spot.v;
    return Math.sqrt(x * x + y * y);
  };

  /** The same for where a point is seen. */
  const farOnScreen = (spot: Spot, point: Point): number =>
    spotOf(view, CAMERA_FOV, aspect, point, seen) ? farFrom(spot, seen) : Infinity;

  /** The same for a figure: the upright line from its feet to its head. */
  const farFromFigure = (spot: Spot, { position, stats }: SimCharacter): number => {
    head.x = position.x;
    head.y = position.y + stats.height;
    head.z = position.z;
    if (!spotOf(view, CAMERA_FOV, aspect, position, seen)) return Infinity;
    if (!spotOf(view, CAMERA_FOV, aspect, head, top)) return Infinity;
    // The nearest spot of the line between the two, which is a line in the picture too.
    const x = (top.u - seen.u) * aspect;
    const y = top.v - seen.v;
    const square = x * x + y * y;
    const towards = (spot.u - seen.u) * aspect * x + (spot.v - seen.v) * y;
    const along = square > 0 ? Math.min(1, Math.max(0, towards / square)) : 0;
    nearest.u = seen.u + (top.u - seen.u) * along;
    nearest.v = seen.v + (top.v - seen.v) * along;
    return farFrom(spot, nearest);
  };

  // Read where it is used: the debug panel changes it while the game runs.
  const near = (): number => entry(FEEL, 'standard').aim.near;

  const atFlame = (sim: Sim, spot: Spot, from: Point, out: { x: number; z: number }): boolean => {
    let found: Point | undefined;
    let least = near();
    for (let i = 0; i < sim.lights.length; i++) {
      const light = sim.lights[i];
      // How far off it is has no say: the skill's range pulls the circle in.
      if (!light || !canQuench(sim, i, from.y)) continue;
      // The cursor is on the flame where it is drawn, and the aim goes to where it is.
      flame.x = light.position.x;
      flame.y = light.position.y + flameRise(rise, light);
      flame.z = light.position.z;
      const far = farOnScreen(spot, flame);
      // He learns nothing of a flame that he is not shown: one that is cut, or behind a wall.
      if (far > least || !drawn(i) || !sim.world.lineOfSight(eyes, light.position)) continue;
      found = light.position;
      least = far;
    }
    // And on the flames of what burns, by the same two rules.
    for (let i = 0; burnableOf(sim, i, burnable); i++) {
      if (!canQuenchThing(sim, i, from.y)) continue;
      const far = farOnScreen(spot, burnable.flame);
      if (far > least || !drawnThing(i) || !sim.world.lineOfSight(eyes, burnable.flame)) continue;
      found = burnable.flame;
      least = far;
    }
    if (!found) return false;
    out.x = found.x;
    out.z = found.z;
    return true;
  };

  const atFigure = (
    sim: Sim,
    { stats }: SimCharacter,
    spot: Spot,
    out: { x: number; z: number },
  ): boolean => {
    let found: SimCharacter | undefined;
    let least = near();
    for (let i = 0; i < sim.characters.length; i++) {
      const other = sim.characters[i];
      if (!other || other.dead || other.stats.side === stats.side) continue;
      const far = farFromFigure(spot, other);
      // He learns nothing of an enemy that he is not shown.
      if (far > least || !shown(i)) continue;
      middle.x = other.position.x;
      middle.y = other.position.y + other.stats.height / 2;
      middle.z = other.position.z;
      if (!sim.world.lineOfSight(eyes, middle)) continue;
      found = other;
      least = far;
    }
    if (!found) return false;
    out.x = found.position.x;
    out.z = found.position.z;
    return true;
  };

  return (skill, spot, from, out) => {
    const data = SKILLS[skill];
    const flames = data?.quenches === true;
    if (!data || !(flames || aimsAtFigures(data))) return false;
    const sim = running();
    const he = sim.characters[player];
    if (!he) return false;
    eyes.x = from.x;
    eyes.y = from.y + he.stats.eyeHeight;
    eyes.z = from.z;
    return flames ? atFlame(sim, spot, from, out) : atFigure(sim, he, spot, out);
  };
}
