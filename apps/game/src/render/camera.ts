// Where the camera stands. Nothing about the game is decided here.
import type { Room } from '@mastema/contracts';
import type { Point } from '@mastema/sim';
import type * as pc from 'playcanvas';

/** What the camera looks at, and where it looks from, in a room without a player. */
const TARGET: Point = { x: -0.6, y: 0, z: -0.5 };
const EYE: Point = { x: 12, y: 16, z: 16 };

/** From what the camera looks at to where it looks from: the same angle wherever it goes. */
const FROM_TARGET: Point = { x: EYE.x - TARGET.x, y: EYE.y - TARGET.y, z: EYE.z - TARGET.z };

/** The camera's field of view, from the top of the picture to the bottom, in degrees. */
export const CAMERA_FOV = 32;

/** The direction on the floor that goes up the screen: away from the camera. */
export const SCREEN_UP = {
  x: -FROM_TARGET.x / Math.hypot(FROM_TARGET.x, FROM_TARGET.z),
  z: -FROM_TARGET.z / Math.hypot(FROM_TARGET.x, FROM_TARGET.z),
} as const;

/** The direction on the floor that goes to the right of the screen. */
export const SCREEN_RIGHT = { x: -SCREEN_UP.z, z: SCREEN_UP.x } as const;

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

/** A room without a player has one fixed view. With a player, the same view is centred on them. */
export function cameraPlace({ spawns }: Room): CameraView {
  const player = spawns.find(({ control }) => control === 'player');
  if (!player) return { eye: { ...EYE }, target: { ...TARGET } };
  return cameraAround(player.position);
}

export function placeCamera(camera: pc.Entity, { eye, target }: CameraView): void {
  camera.setLocalPosition(eye.x, eye.y, eye.z);
  camera.lookAt(target.x, target.y, target.z);
}
