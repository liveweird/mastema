// The little of turning that posing the spider needs. No engine, so that tests run it in Node. What
// it writes into, the caller owns.
import type { Vec } from './shape';

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

export const createQuat = (): Quat => ({ x: 0, y: 0, z: 0, w: 1 });

/** A turn about +y: a heading, from +z towards +x. */
export function aboutY(angle: number, out: Quat): Quat {
  out.x = 0;
  out.y = Math.sin(angle / 2);
  out.z = 0;
  out.w = Math.cos(angle / 2);
  return out;
}

/** `a` after `b`: first `b` about its own axes, then `a`. `out` may be either. */
export function times(a: Quat, b: Quat, out: Quat): Quat {
  const x = a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y;
  const y = a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x;
  const z = a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w;
  const w = a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z;
  out.x = x;
  out.y = y;
  out.z = z;
  out.w = w;
  return out;
}

const across = createQuat();
const down = createQuat();

/** A nose raised by `pitch`, then a turn to the side by `yaw`, both from `from`. */
export function tipped(from: Quat, yaw: number, pitch: number, out: Quat): Quat {
  across.x = -Math.sin(pitch / 2);
  across.y = 0;
  across.z = 0;
  across.w = Math.cos(pitch / 2);
  times(aboutY(yaw, down), across, across);
  return times(from, across, out);
}

/** `v` turned by `q`, written into `out`, which may be `v`. */
export function turned(q: Quat, v: Readonly<Vec>, out: Vec): Vec {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  const x = v.x + q.w * tx + q.y * tz - q.z * ty;
  const y = v.y + q.w * ty + q.z * tx - q.x * tz;
  const z = v.z + q.w * tz + q.x * ty - q.y * tx;
  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}

/**
 * The turn that takes +x along the way from `from` to `to`, and +y as near to `up` as that leaves.
 */
export function along(from: Readonly<Vec>, to: Readonly<Vec>, up: Readonly<Vec>, out: Quat): Quat {
  let ax = to.x - from.x;
  let ay = to.y - from.y;
  let az = to.z - from.z;
  const length = Math.hypot(ax, ay, az) || 1;
  ax /= length;
  ay /= length;
  az /= length;
  const share = up.x * ax + up.y * ay + up.z * az;
  let bx = up.x - ax * share;
  let by = up.y - ay * share;
  let bz = up.z - az * share;
  const other = Math.hypot(bx, by, bz) || 1;
  bx /= other;
  by /= other;
  bz /= other;
  const cx = ay * bz - az * by;
  const cy = az * bx - ax * bz;
  const cz = ax * by - ay * bx;
  // The quaternion of the matrix whose columns are the three.
  const trace = ax + by + cz;
  if (trace > 0) {
    const s = 2 * Math.sqrt(trace + 1);
    out.w = s / 4;
    out.x = (bz - cy) / s;
    out.y = (cx - az) / s;
    out.z = (ay - bx) / s;
  } else if (ax > by && ax > cz) {
    const s = 2 * Math.sqrt(1 + ax - by - cz);
    out.w = (bz - cy) / s;
    out.x = s / 4;
    out.y = (bx + ay) / s;
    out.z = (cx + az) / s;
  } else if (by > cz) {
    const s = 2 * Math.sqrt(1 + by - ax - cz);
    out.w = (cx - az) / s;
    out.x = (bx + ay) / s;
    out.y = s / 4;
    out.z = (cy + bz) / s;
  } else {
    const s = 2 * Math.sqrt(1 + cz - ax - by);
    out.w = (ay - bx) / s;
    out.x = (cx + az) / s;
    out.y = (cy + bz) / s;
    out.z = s / 4;
  }
  return out;
}
