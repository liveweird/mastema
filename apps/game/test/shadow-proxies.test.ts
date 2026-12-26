import type { Point } from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { proxyGeometry } from '../src/scene/shadow-proxies';

/** The volume that triangles enclose: less than nothing where they look inwards. */
function volume({ positions, indices }: ReturnType<typeof proxyGeometry>): number {
  const at = (corner = 0): [number, number, number] => [
    positions[corner * 3] ?? NaN,
    positions[corner * 3 + 1] ?? NaN,
    positions[corner * 3 + 2] ?? NaN,
  ];
  let sum = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [at(indices[i]), at(indices[i + 1]), at(indices[i + 2])];
    sum +=
      a[0] * (b[1] * c[2] - b[2] * c[1]) +
      a[1] * (b[2] * c[0] - b[0] * c[2]) +
      a[2] * (b[0] * c[1] - b[1] * c[0]);
  }
  return sum / 6;
}

describe('the proxy of a box', () => {
  it('that its model does not fill is the box, whose faces look outwards', () => {
    const barrel: Point = { x: 1.8, y: 2, z: 1.8 };

    expect(volume(proxyGeometry(barrel, false))).toBeCloseTo(1.8 * 2 * 1.8, 9);
  });

  it('that its model fills has a core 15 cm inside it, whose faces look inwards', () => {
    const wall: Point = { x: 2, y: 4, z: 1 };

    expect(volume(proxyGeometry(wall, true))).toBeCloseTo(2 * 4 * 1 - 1.7 * 3.7 * 0.7, 9);
  });

  it('can have a core of its own depth along each axis', () => {
    const door: Point = { x: 0.3, y: 3.3, z: 2.1 };
    const inset = { x: 0.14, y: 0.01, z: 0.01 };

    expect(volume(proxyGeometry(door, true, inset))).toBeCloseTo(
      0.3 * 3.3 * 2.1 - 0.02 * 3.28 * 2.08,
      9,
    );
  });

  it('reaches as far as the box and no further', () => {
    const { positions } = proxyGeometry({ x: 2, y: 4, z: 1 }, true);
    const reach = (axis: number): number =>
      Math.max(...positions.filter((_, i) => i % 3 === axis).map(Math.abs));

    expect([reach(0), reach(1), reach(2)]).toEqual([1, 2, 0.5]);
  });
});
