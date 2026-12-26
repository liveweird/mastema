// Between the picture and the world: the point of a floor under the cursor, and the spot where a
// point of the world is seen. Plain geometry, so that tests run it in Node.
import type { Point } from '@mastema/sim';

import { CAMERA_FOV, type CameraView } from '../render/camera';

/** A point of the picture, as shares of its width and height from its top left corner. */
export interface Spot {
  u: number;
  v: number;
}

/** The point of the floor at this height that is seen at a spot of the picture, written into `out`. */
export type AimAt = (spot: Spot, out: { x: number; z: number }, height: number) => boolean;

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

/** The camera's own directions: ahead, to its right, which is level, and up. */
const axes = { x: 0, y: 0, z: 0, rightX: 0, rightZ: 0, upX: 0, upY: 0, upZ: 0 };

function axesOf(eye: Point, target: Point): typeof axes {
  let x = target.x - eye.x;
  let y = target.y - eye.y;
  let z = target.z - eye.z;
  const length = Math.hypot(x, y, z);
  x /= length;
  y /= length;
  z /= length;
  const level = Math.hypot(x, z);
  axes.x = x;
  axes.y = y;
  axes.z = z;
  axes.rightX = -z / level;
  axes.rightZ = x / level;
  axes.upX = -axes.rightZ * y;
  axes.upY = axes.rightZ * x - axes.rightX * z;
  axes.upZ = axes.rightX * y;
  return axes;
}

/**
 * Writes into `out` where the ray through a spot of the picture meets the floor at `height`, that of
 * the player's feet. Returns false, and leaves `out` as it was, when the ray does not come down to it.
 */
export function floorUnder(
  { eye, target }: CameraView,
  fov: number,
  aspect: number,
  { u, v }: Spot,
  out: { x: number; z: number },
  height = 0,
): boolean {
  const { x, y, z, rightX, rightZ, upX, upY, upZ } = axesOf(eye, target);
  // The vertical field of view, as the engine takes it.
  const half = Math.tan((fov * Math.PI) / 360);
  const across = (2 * u - 1) * half * aspect;
  const rise = (1 - 2 * v) * half;
  const down = y + upY * rise;
  if (down >= 0 || eye.y <= height) return false;
  const far = (height - eye.y) / down;
  out.x = eye.x + (x + rightX * across + upX * rise) * far;
  out.z = eye.z + (z + rightZ * across + upZ * rise) * far;
  return true;
}

/**
 * Writes into `out` the spot of the picture where a point is seen; it may lie outside the picture.
 * Returns false, and leaves `out` as it was, for a point behind the camera.
 */
export function spotOf(
  { eye, target }: CameraView,
  fov: number,
  aspect: number,
  point: Point,
  out: Spot,
): boolean {
  const { x, y, z, rightX, rightZ, upX, upY, upZ } = axesOf(eye, target);
  const dx = point.x - eye.x;
  const dy = point.y - eye.y;
  const dz = point.z - eye.z;
  const ahead = dx * x + dy * y + dz * z;
  if (ahead <= 0) return false;
  const half = Math.tan((fov * Math.PI) / 360);
  out.u = ((dx * rightX + dz * rightZ) / ahead / (half * aspect) + 1) / 2;
  out.v = (1 - (dx * upX + dy * upY + dz * upZ) / ahead / half) / 2;
  return true;
}

/** The aim through a camera that moves, on a picture of this shape. `view` is where it stands. */
export function createAim(aspect: number, view: CameraView): AimAt {
  return (spot, out, height) => floorUnder(view, CAMERA_FOV, aspect, spot, out, height);
}
