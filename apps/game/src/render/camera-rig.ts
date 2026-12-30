// Where the camera is, tick by tick: it eases after the player's character, and ahead towards the
// cursor, and as near as the player has brought it. It follows from the ticks, the cursor and the
// zoom alone. No engine here, so that tests run it in Node.
import type { Camera } from '@mastema/contracts';
import { type Point, TICKS_PER_SECOND } from '@mastema/sim';

import type { Duel } from '../duel';
import type { Spot } from '../input/aim';
import { cameraAround, type CameraView, SCREEN_RIGHT, SCREEN_UP, zoomWithin } from './camera';

/** So near to where it goes, in metres, it is there. Or it would creep, and the aim with it. */
const THERE = 0.001;
/** The same for the zoom, as a share. */
const ZOOMED = 0.0005;

export interface CameraRig {
  /** Where it is after the last tick. The aim goes through it. The same object for good. */
  readonly now: CameraView;
  /**
   * Moves it on by one tick, towards the character at `at`, and ahead towards the spot of the
   * picture under the cursor, if there is one.
   */
  step(at: Point, cursor: Spot | null): void;
  /** Puts it on the character at once, without a look ahead: a fight begins. The zoom stays. */
  reset(at: Point): void;
  /**
   * Has it go to `share` of how far off it stands of itself, or as near to that as it may. It eases
   * there tick by tick, and the look ahead with it, so that the picture only grows.
   */
  zoomTo(share: number): void;
  /** Its share after the last tick. */
  zoom(): number;
  /** Writes into `out` the view `part` of the way through the last tick. Returns `out`. */
  between(part: number, out: CameraView): CameraView;
}

interface Place {
  x: number;
  y: number;
  z: number;
}

function copy(from: Point, to: Place): void {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
}

/**
 * `numbers` are read where they are used, so that a change of them holds at once. It starts at the
 * `share` that `zoomTo` would have it go to.
 */
export function createCameraRig(
  numbers: Pick<Camera, 'lookAhead' | 'halfLife'>,
  start: Point,
  share = 1,
): CameraRig {
  /** What it looks at, after the last tick and after the one before it. */
  const at: Place = { x: 0, y: 0, z: 0 };
  const before: Place = { x: 0, y: 0, z: 0 };
  const goal: Place = { x: 0, y: 0, z: 0 };
  const shown: Place = { x: 0, y: 0, z: 0 };
  const now = cameraAround(start);
  /** How far off it is, as a share: where it goes, and after the last two ticks. */
  const zoom = { goal: zoomWithin(share), now: 1, before: 1 };

  /**
   * The character, and ahead of it by the cursor's place on the screen: not by the point of the
   * floor under it, which moves with the camera.
   */
  const aimFor = (character: Point, cursor: Spot | null): void => {
    copy(character, goal);
    if (!cursor) return;
    // From the middle of the picture: 1 at its right edge and at its top.
    const right = 2 * cursor.u - 1;
    const up = 1 - 2 * cursor.v;
    const far = (numbers.lookAhead * zoom.now) / Math.max(1, Math.hypot(right, up));
    goal.x += (SCREEN_RIGHT.x * right + SCREEN_UP.x * up) * far;
    goal.z += (SCREEN_RIGHT.z * right + SCREEN_UP.z * up) * far;
  };

  const reset = (character: Point): void => {
    copy(character, at);
    copy(character, before);
    zoom.now = zoom.goal;
    zoom.before = zoom.goal;
    cameraAround(at, now, zoom.now);
  };
  reset(start);

  return {
    now,
    step: (character, cursor) => {
      copy(at, before);
      zoom.before = zoom.now;
      const { halfLife } = numbers;
      /** The share of the way that is left which one tick goes. */
      const rate = halfLife > 0 ? 1 - Math.pow(0.5, 1 / (halfLife * TICKS_PER_SECOND)) : 1;
      const further = zoom.goal - zoom.now;
      zoom.now = Math.abs(further) <= ZOOMED ? zoom.goal : zoom.now + further * rate;
      aimFor(character, cursor);
      const x = goal.x - at.x;
      const y = goal.y - at.y;
      const z = goal.z - at.z;
      if (Math.hypot(x, y, z) <= THERE) copy(goal, at);
      else {
        at.x += x * rate;
        at.y += y * rate;
        at.z += z * rate;
      }
      cameraAround(at, now, zoom.now);
    },
    reset,
    zoomTo: (wanted) => {
      zoom.goal = zoomWithin(wanted);
    },
    zoom: () => zoom.now,
    between: (part, out) => {
      const rest = 1 - part;
      shown.x = before.x * rest + at.x * part;
      shown.y = before.y * rest + at.y * part;
      shown.z = before.z * rest + at.z * part;
      return cameraAround(shown, out, zoom.before + (zoom.now - zoom.before) * part);
    },
  };
}

/** Steps the rig with the fight, once a tick, after the player's character. */
export function followWithRig(
  rig: CameraRig,
  duel: Pick<Duel, 'listen'>,
  player: number,
  cursor: () => Spot | null,
): void {
  duel.listen({
    ticked: (sim) => {
      const character = sim.characters[player];
      if (character) rig.step(character.position, cursor());
    },
    restarted: (sim) => {
      const character = sim.characters[player];
      if (character) rig.reset(character.position);
    },
  });
}
