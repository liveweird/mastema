// The simple shapes that hang on a character, and the dirt on it.
import type { Shape } from '@mastema/contracts';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { GRIME_SIZE, paintGrime } from '../src/render/characters/grime';
import { fieldAt } from '../src/render/characters/palette';
import { type Skin, skinOf } from '../src/render/characters/rings';

const HORN = {
  what: 'horn',
  column: 2,
  row: 3,
  top: [1, 1, 1] as [number, number, number],
  bottom: [0, 0, 0] as [number, number, number],
  metal: 0,
  rough: 1,
};
const NONE = { x: 0, y: 0, z: 0 };
/** An ear: a stump, a wide middle and a tip, well off the middle. */
const EAR: Shape = {
  what: 'horn',
  at: { x: 0.5, y: 1, z: 0 },
  turn: { x: 0, y: 0, z: -90 },
  mirrored: false,
  sides: 6,
  sharp: false,
  rings: [
    { up: 0, x: 0, z: 0, wide: 0.2, deep: 0.1 },
    { up: 0.3, x: 0, z: 0, wide: 0.4, deep: 0.1 },
    { up: 1, x: 0, z: 0, wide: 0, deep: 0 },
  ],
};

const points = (numbers: readonly number[]): pc.Vec3[] =>
  Array.from(
    { length: numbers.length / 3 },
    (_, i) => new pc.Vec3(numbers.slice(i * 3, i * 3 + 3)),
  );

/** What a skin holds, in cubic units: above 0 only if its faces look outwards and leave no gap. */
function volume({ positions }: Skin): number {
  const corners = points(positions);
  let sum = 0;
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = [corners[i], corners[i + 1], corners[i + 2]];
    if (a && b && c) sum += a.dot(new pc.Vec3().cross(b, c)) / 6;
  }
  return sum;
}

describe.each([false, true])('a shape with sharp faces: %s', (sharp) => {
  const alone = skinOf([{ ...EAR, sharp }], [HORN]);
  const pair = skinOf([{ ...EAR, sharp, mirrored: true }], [HORN]);

  it('is closed and looks outwards, on either side', () => {
    expect(volume(alone)).toBeGreaterThan(0.01);
    expect(volume(pair)).toBeCloseTo(2 * volume(alone), 9);
  });

  it('has normals of length 1 that agree with its faces', () => {
    const [corners, normals] = [points(pair.positions), points(pair.normals)];
    normals.forEach((normal, i) => {
      expect(normal.length()).toBeCloseTo(1, 6);
      const first = i - (i % 3);
      const [a, b, c] = [corners[first], corners[first + 1], corners[first + 2]];
      if (!a || !b || !c) throw new Error('A face lacks a corner');
      const face = new pc.Vec3().cross(new pc.Vec3().sub2(b, a), new pc.Vec3().sub2(c, a));
      expect(normal.dot(face)).toBeGreaterThan(0);
    });
  });

  it('stands where it is put, turned, and again with x the other way', () => {
    const xs = points(pair.positions).map(({ x }) => x);
    expect(Math.max(...xs)).toBeCloseTo(1.5, 9);
    expect(Math.min(...xs)).toBeCloseTo(-1.5, 9);
    expect(Math.min(...points(alone.positions).map(({ x }) => x))).toBeCloseTo(0.5, 9);
  });
});

describe('the colour of a shape', () => {
  it('runs from the top of its field at the tip to the bottom at the foot', () => {
    const { positions, uvs } = skinOf([{ ...EAR, turn: NONE }], [HORN]);
    points(positions).forEach(({ y }, i) => {
      const [u, v] = fieldAt(HORN, 2 - y);
      expect(uvs[i * 2]).toBeCloseTo(u, 9);
      expect(uvs[i * 2 + 1]).toBeCloseTo(v, 9);
    });
  });

  it('must be in the palette', () => {
    expect(() => skinOf([{ ...EAR, what: 'gold' }], [HORN])).toThrow("no 'gold'");
  });
});

describe('the dirt', () => {
  const { colour, normal } = paintGrime();
  const at = (pixels: Uint8Array, x: number, y: number): number =>
    pixels[(y * GRIME_SIZE + x) * 4] ?? 0;

  it('is the same every time', () => {
    expect(paintGrime().colour).toEqual(colour);
  });

  it('meets itself at the edges as softly as anywhere else', () => {
    const steps = (from: number, to: number): number =>
      Math.max(
        ...Array.from({ length: GRIME_SIZE }, (_, y) =>
          Math.abs(at(colour, from, y) - at(colour, to, y)),
        ),
      );
    const within = Math.max(...Array.from({ length: 40 }, (_, i) => steps(i * 6, i * 6 + 1)));
    expect(steps(GRIME_SIZE - 1, 0)).toBeLessThanOrEqual(within * 1.2);
  });

  it('leaves some of a surface clean and blackens none', () => {
    const reds = Array.from({ length: GRIME_SIZE ** 2 }, (_, i) => colour[i * 4] ?? 0);
    expect(Math.max(...reds)).toBe(255);
    expect(Math.min(...reds)).toBeGreaterThan(80);
  });

  it('has dents that face mostly outwards', () => {
    const outwards = Array.from({ length: GRIME_SIZE ** 2 }, (_, i) => normal[i * 4 + 2] ?? 0);
    expect(Math.min(...outwards)).toBeGreaterThan(160);
  });
});
