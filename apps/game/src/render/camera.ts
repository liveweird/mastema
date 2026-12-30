// Where the camera stands. Nothing about the game is decided here.
import type { Room } from '@mastema/contracts';
import type { Point } from '@mastema/sim';
import type * as pc from 'playcanvas';

import { CAMERAS, entry } from '../content';

const CAMERA = entry(CAMERAS, 'standard');
const { eye: FROM_TARGET, still: STILL, fieldOfView, zoom: ZOOM } = CAMERA;

/** The camera's field of view, from the top of the picture to the bottom, in degrees. */
export const CAMERA_FOV = fieldOfView;

/** The nearest to `share` that the player can have, of how far off the camera stands of itself. */
export const zoomWithin = (share: number): number =>
  Math.min(ZOOM.farthest, Math.max(ZOOM.nearest, share));

// Where the camera stands from what it looks at is read at each use, here and below: the debug
// panel changes it while the game runs.

/** The direction on the floor that goes up the screen: away from the camera. */
export const SCREEN_UP = {
  get x(): number {
    return -FROM_TARGET.x / Math.hypot(FROM_TARGET.x, FROM_TARGET.z);
  },
  get z(): number {
    return -FROM_TARGET.z / Math.hypot(FROM_TARGET.x, FROM_TARGET.z);
  },
};

/** The direction on the floor that goes to the right of the screen. */
export const SCREEN_RIGHT = {
  get x(): number {
    return -SCREEN_UP.z;
  },
  get z(): number {
    return SCREEN_UP.x;
  },
};

/** The floor that the camera hides behind a thing, for each metre that the thing stands over it. */
export interface Slopes {
  /** Towards −x, in metres. */
  x: number;
  /** Towards −z, in metres. */
  z: number;
}

/**
 * How far behind a thing the camera hides the floor for each metre of its height, by the slope of its
 * look at the floor where it looks, with its look ahead as far as it goes, written into `out`. The
 * eye is towards +x and +z of all that it looks at. It is a measure and no bound: a tall thing hides
 * more, for the eye is not far above it, and so does one further from the eye. The zoom leaves it as
 * it is, for the look ahead goes with it.
 */
export function hiddenPerMetre(out: Slopes = { x: 0, z: 0 }): Slopes {
  out.x = (FROM_TARGET.x + CAMERA.lookAhead) / FROM_TARGET.y;
  out.z = (FROM_TARGET.z + CAMERA.lookAhead) / FROM_TARGET.y;
  return out;
}

/** A place on a floor, from the point that the camera looks at, in metres. */
export interface FloorPoint {
  x: number;
  z: number;
}

/** The corners of the picture, round from its left bottom one: to the right and up, from its middle. */
const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const;

/**
 * The four corners of the floor that a picture `aspect` times as wide as high shows, `over` metres
 * above what the camera looks at, or below it where negative, without its look ahead, from `zoom`
 * times as far off as it stands of itself. All between the four is shown, but for what stands in the
 * way. The floor has to lie under the eye.
 */
export function floorShown(aspect: number, over: number, zoom = 1): FloorPoint[] {
  const height = FROM_TARGET.y * zoom;
  const flat = Math.hypot(FROM_TARGET.x, FROM_TARGET.z) * zoom;
  const far = Math.hypot(flat, height);
  const high = Math.tan((CAMERA.fieldOfView * Math.PI) / 360);
  return CORNERS.map(([right, up]) => {
    // The ray through the corner, for each metre along the look: what it goes over the floor away
    // from the eye and to the right, and down. It is followed to the height of the floor.
    const away = (flat + up * high * height) / far;
    const aside = right * high * aspect;
    const down = (height - up * high * flat) / far;
    const length = (height - over) / down;
    const ahead = away * length - flat;
    return {
      x: SCREEN_UP.x * ahead + SCREEN_RIGHT.x * aside * length,
      z: SCREEN_UP.z * ahead + SCREEN_RIGHT.z * aside * length,
    };
  });
}

export interface CameraView {
  readonly eye: { x: number; y: number; z: number };
  readonly target: { x: number; y: number; z: number };
}

/** The view that looks at `at` from `zoom` times as far off as it is of itself, written into `out`. */
export function cameraAround(
  at: Point,
  out: CameraView = { eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 } },
  zoom = 1,
): CameraView {
  out.target.x = at.x;
  out.target.y = at.y;
  out.target.z = at.z;
  out.eye.x = at.x + FROM_TARGET.x * zoom;
  out.eye.y = at.y + FROM_TARGET.y * zoom;
  out.eye.z = at.z + FROM_TARGET.z * zoom;
  return out;
}

/** Where the camera starts: on the player, or at its fixed place in a room without one. */
export function cameraPlace({ spawns }: Room): CameraView {
  const player = spawns.find(({ control }) => control === 'player');
  if (!player) return { eye: { ...STILL.eye }, target: { ...STILL.target } };
  return cameraAround(player.position);
}

export function copyView({ eye, target }: CameraView, to: CameraView): void {
  to.eye.x = eye.x;
  to.eye.y = eye.y;
  to.eye.z = eye.z;
  to.target.x = target.x;
  to.target.y = target.y;
  to.target.z = target.z;
}

export function placeCamera(camera: pc.Entity, { eye, target }: CameraView): void {
  camera.setLocalPosition(eye.x, eye.y, eye.z);
  camera.lookAt(target.x, target.y, target.z);
}
