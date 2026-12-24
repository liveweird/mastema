// The point of the floor under the cursor. Plain geometry, so that tests run it in Node.
import type { Point } from '@mastema/sim';

import { CAMERA_FOV, cameraAround, type CameraView } from '../render/camera';

/** A point of the picture, as shares of its width and height from its top left corner. */
export interface Spot {
  u: number;
  v: number;
}

/** A point of the floor, written into `out`, for a player who stands at `at`. */
export type AimAt = (at: Point, spot: Spot, out: { x: number; z: number }) => boolean;

/**
 * Which spot of the picture is at `x`, `y` of a canvas element of this size. The element shows the
 * whole picture, with its shape kept and bars beside it (`object-fit: contain`). A point in a bar
 * gives the nearest edge. Returns `out`.
 */
export function spotInPicture(
  x: number,
  y: number,
  element: { readonly width: number; readonly height: number },
  picture: { readonly width: number; readonly height: number },
  out: Spot,
): Spot {
  const scale = Math.min(element.width / picture.width, element.height / picture.height);
  const width = picture.width * scale;
  const height = picture.height * scale;
  const share = (value: number): number => Math.min(1, Math.max(0, value));
  out.u = share((x - (element.width - width) / 2) / width);
  out.v = share((y - (element.height - height) / 2) / height);
  return out;
}

/**
 * Writes into `out` where the ray through a spot of the picture meets the floor, at height 0.
 * Returns false, and leaves `out` as it was, when the ray does not come down.
 */
export function floorUnder(
  { eye, target }: CameraView,
  fov: number,
  aspect: number,
  { u, v }: Spot,
  out: { x: number; z: number },
): boolean {
  // The camera's own directions: ahead, to its right, which is level, and up.
  let x = target.x - eye.x;
  let y = target.y - eye.y;
  let z = target.z - eye.z;
  const length = Math.hypot(x, y, z);
  x /= length;
  y /= length;
  z /= length;
  const level = Math.hypot(x, z);
  const rightX = -z / level;
  const rightZ = x / level;
  const upX = -rightZ * y;
  const upY = rightZ * x - rightX * z;
  const upZ = rightX * y;
  // The vertical field of view, as the engine takes it.
  const half = Math.tan((fov * Math.PI) / 360);
  const across = (2 * u - 1) * half * aspect;
  const rise = (1 - 2 * v) * half;
  const down = y + upY * rise;
  if (down >= 0) return false;
  const far = -eye.y / down;
  out.x = eye.x + (x + rightX * across + upX * rise) * far;
  out.z = eye.z + (z + rightZ * across + upZ * rise) * far;
  return true;
}

/** The aim through the camera that follows the player, on a picture of this shape. */
export function createAim(aspect: number): AimAt {
  const view = cameraAround({ x: 0, y: 0, z: 0 });
  return (at, spot, out) => floorUnder(cameraAround(at, view), CAMERA_FOV, aspect, spot, out);
}
