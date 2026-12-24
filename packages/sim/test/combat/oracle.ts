// A second way to tell whether a body overlaps an area, with the angles that the simulation may not
// take, to hold the hit test against.
import type { Area } from '../../src';

/** Nearer to the edge of an area than this, rounding may say either. */
const EDGE = 1e-6;

/** How far a point is from the straight line from `x1`, `z1` to `x2`, `z2`. */
function toSegment(x: number, z: number, x1: number, z1: number, x2: number, z2: number): number {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const share = Math.min(1, Math.max(0, ((x - x1) * dx + (z - z1) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - x1 - share * dx, z - z1 - share * dz);
}

export function insideByAngles(area: Area, x: number, z: number, radius: number): boolean | 'edge' {
  const dx = x - area.x;
  const dz = z - area.z;
  const far = Math.hypot(dx, dz);
  const middle = Math.atan2(area.dirZ, area.dirX);
  let off = Math.abs(Math.atan2(dz, dx) - middle);
  if (off > Math.PI) off = 2 * Math.PI - off;
  const half = (area.arc * Math.PI) / 360;
  let gap: number;
  if (off <= half) {
    gap = Math.max(0, far - area.radius);
  } else {
    gap = Math.min(
      ...[middle - half, middle + half].map((edge) =>
        toSegment(
          x,
          z,
          area.x,
          area.z,
          area.x + area.radius * Math.cos(edge),
          area.z + area.radius * Math.sin(edge),
        ),
      ),
    );
  }
  if (Math.abs(gap - radius) < EDGE) return 'edge';
  return gap < radius;
}
