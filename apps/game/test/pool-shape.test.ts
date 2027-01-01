// How far a pool of oil is drawn each way: it ends at stone that stands over it, and at the edge of
// what it lies on.
import type { Box } from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { POOL_RAYS, reachesOf } from '../src/scene/pool-shape';

const box = (x: number, y: number, z: number, wide: number, high: number, long: number): Box => ({
  centre: { x, y, z },
  size: { x: wide, y: high, z: long },
});

const FLOOR = box(0, -0.15, 0, 20, 0.3, 20);
const WANTED = new Float32Array(POOL_RAYS).fill(0.75);

/** The reach along +x, and that along -x. */
function ends(boxes: readonly Box[], at: { x: number; y: number; z: number }): [number, number] {
  const out = new Float32Array(POOL_RAYS);
  reachesOf(boxes, at, WANTED, out);
  return [out[0] ?? -1, out[POOL_RAYS / 2] ?? -1];
}

describe('the outline of a pool', () => {
  it('is whole on an open floor', () => {
    const out = new Float32Array(POOL_RAYS);
    reachesOf([FLOOR], { x: 0, y: 0, z: 0 }, WANTED, out);

    expect([...out]).toEqual([...WANTED]);
  });

  it('ends at a wall, and comes out on none of its other side', () => {
    // Its face is 0.05 m from the middle, as where a flask stops.
    const wall = box(0.2, 1.5, 0, 0.3, 3, 4);

    const [towards, away] = ends([FLOOR, wall], { x: 0, y: 0, z: 0 });

    expect(towards).toBeLessThanOrEqual(0.05);
    expect(away).toBeCloseTo(0.75, 5);
  });

  it('does not hang over the edge of the crate that it lies on', () => {
    const crate = box(0, 0.5, 0, 1, 1, 1);

    const [towards, away] = ends([FLOOR, crate], { x: 0.2, y: 1, z: 0 });

    expect(towards).toBeGreaterThan(0.25);
    expect(towards).toBeLessThanOrEqual(0.36);
    expect(away).toBeGreaterThan(0.65);
  });

  it('is not stopped by what hangs high over it', () => {
    const beam = box(0.4, 2.5, 0, 0.3, 0.3, 4);

    expect(ends([FLOOR, beam], { x: 0, y: 0, z: 0 })[0]).toBeCloseTo(0.75, 5);
  });
});
