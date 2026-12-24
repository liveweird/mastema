// Where the camera stands. Nothing about the game is decided here.
import type { Room } from '@mastema/contracts';
import type { Point } from '@mastema/sim';
import type * as pc from 'playcanvas';

import { CAMERAS, entry } from '../content';

const { eye: FROM_TARGET, still: STILL, fieldOfView } = entry(CAMERAS, 'standard');

/** The camera's field of view, from the top of the picture to the bottom, in degrees. */
export const CAMERA_FOV = fieldOfView;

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

export interface CameraView {
  readonly eye: { x: number; y: number; z: number };
  readonly target: { x: number; y: number; z: number };
}

/** The view that looks at `at`, written into `out`. */
export function cameraAround(
  at: Point,
  out: CameraView = { eye: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 } },
): CameraView {
  out.target.x = at.x;
  out.target.y = at.y;
  out.target.z = at.z;
  out.eye.x = at.x + FROM_TARGET.x;
  out.eye.y = at.y + FROM_TARGET.y;
  out.eye.z = at.z + FROM_TARGET.z;
  return out;
}

/** Where the camera starts: on the player, or at its fixed place in a room without one. */
export function cameraPlace({ spawns }: Room): CameraView {
  const player = spawns.find(({ control }) => control === 'player');
  if (!player) return { eye: { ...STILL.eye }, target: { ...STILL.target } };
  return cameraAround(player.position);
}

export function placeCamera(camera: pc.Entity, { eye, target }: CameraView): void {
  camera.setLocalPosition(eye.x, eye.y, eye.z);
  camera.lookAt(target.x, target.y, target.z);
}
