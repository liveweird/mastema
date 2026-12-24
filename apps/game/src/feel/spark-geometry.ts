// The flat star of a spark: rays about a core, strong in the middle and gone at the tips. No engine
// here, so that tests run it in Node.
import type { FlatGeometry } from '../render/markings/geometry';

/** How far out the rays of a star with no core begin. */
const APART = 0.35;
/** Every second ray is this much shorter. */
const SHORT = 0.62;
/** The share of its place in the circle that the foot of a ray takes. */
const WIDTH = 0.6;

/**
 * A star in the plane of x and y, within a circle of radius 1. `core` is the radius of its middle;
 * with 0 it has none, and its rays are shards that stand apart.
 */
export function starGeometry(rays: number, core: number): FlatGeometry {
  const positions: number[] = [];
  const alphas: number[] = [];
  const indices: number[] = [];
  const add = (radius: number, angle: number, alpha: number): number => {
    positions.push(radius * Math.cos(angle), radius * Math.sin(angle), 0);
    return alphas.push(alpha) - 1;
  };
  const step = (2 * Math.PI) / rays;
  const half = (step * WIDTH) / 2;
  const foot = core > 0 ? core : APART;
  for (let i = 0; i < rays; i++) {
    const angle = i * step;
    indices.push(
      add(foot, angle - half, 0.9),
      add(i % 2 === 0 ? 1 : SHORT, angle, 0),
      add(foot, angle + half, 0.9),
    );
  }
  if (core > 0) {
    const middle = add(0, 0, 1);
    const ring = Array.from({ length: rays }, (_, i) => add(core, i * step, 0.75));
    for (let i = 0; i < rays; i++) {
      indices.push(middle, ring[i] ?? 0, ring[(i + 1) % rays] ?? 0);
    }
  }
  return { positions, alphas, indices };
}
