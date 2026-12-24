import { describe, expect, it } from 'vitest';

import type { FlatGeometry } from '../src/render/markings/geometry';
import {
  arcsGeometry,
  edgesGeometry,
  type MarkLook,
  rememberedLook,
  ringLook,
} from '../src/render/view/floor-marks';

const mark = (age: number, strength = 1) => ({ x: 0, y: 0, z: 0, age, strength });
const newLook = (): MarkLook => ({ size: 0, alpha: 0 });

const vertices = ({ positions, alphas }: FlatGeometry) =>
  alphas.map((alpha, i) => {
    const [x = 0, y = 0, z = 0] = positions.slice(3 * i, 3 * i + 3);
    return { y, far: Math.hypot(x, z), off: (Math.atan2(x, z) * 180) / Math.PI, alpha };
  });

describe('a ring where one is heard', () => {
  it('opens and fades as it does, and is faint from the start', () => {
    const looks = [0, 0.25, 0.5, 0.75, 0.99].map((age) => ringLook(mark(age), newLook()));

    for (let i = 1; i < looks.length; i++) {
      expect(looks[i]?.size).toBeGreaterThan(looks[i - 1]?.size ?? Infinity);
      expect(looks[i]?.alpha).toBeLessThan(looks[i - 1]?.alpha ?? 0);
    }
    expect(looks[0]?.size).toBeGreaterThan(0);
    expect(looks[0]?.alpha).toBeLessThanOrEqual(0.5);
    expect(looks[4]?.alpha).toBeLessThan(0.01);
  });

  it('shows less the more there is of the body', () => {
    expect(ringLook(mark(0.2, 0.5), newLook()).alpha).toBeCloseTo(
      ringLook(mark(0.2), newLook()).alpha / 2,
      9,
    );
  });
});

describe('the mark where one was noticed last', () => {
  it('stays for most of its time, dimmer than a ring, and keeps its size', () => {
    const looks = [0, 0.5, 0.99].map((age) => rememberedLook(mark(age), 0, newLook()));

    expect(looks[0]?.alpha).toBeLessThan(ringLook(mark(0), newLook()).alpha);
    expect(looks[1]?.alpha).toBeGreaterThan((looks[0]?.alpha ?? 0) * 0.7);
    expect(looks[2]?.alpha).toBeLessThan(0.01);
    expect(new Set(looks.map(({ size }) => size)).size).toBe(1);
  });
});

describe('the mark on a lit floor', () => {
  it('is stronger the more light there is, for a bright floor hides more', () => {
    const [dark, half, lit] = [0, 0.5, 1].map(
      (level) => rememberedLook(mark(0), level, newLook()).alpha,
    );

    expect(half).toBeGreaterThan(dark ?? 1);
    expect(lit).toBeGreaterThan(half ?? 1);
    expect(lit).toBeLessThan(1);
  });
});

describe('the flat shapes', () => {
  it('make a whole ring, soft on both sides', () => {
    const all = vertices(arcsGeometry(1, 0.2, 1, 360));

    expect(all.every(({ y }) => y === 0)).toBe(true);
    for (const { far, alpha } of all) {
      expect(far).toBeGreaterThan(0.8 - 1e-9);
      expect(far).toBeLessThan(1 + 1e-9);
      expect(alpha).toBe(Math.abs(far - 0.9) < 1e-6 ? 1 : 0);
    }
  });

  it('make a broken ring of as many parts as asked, with gaps between them', () => {
    const { indices, alphas, positions } = arcsGeometry(0.4, 0.1, 3, 80);
    const angles = vertices({ indices, alphas, positions }).map(({ off }) => (off + 360) % 120);

    expect(Math.min(...angles.map((angle) => Math.min(angle, 120 - angle)))).toBeCloseTo(0, 6);
    expect(angles.filter((angle) => angle > 41 && angle < 79)).toEqual([]);
    expect(Math.max(...indices)).toBeLessThan(alphas.length);
  });

  it('draw the two edges of a sight cone from beside the body, as far as asked', () => {
    const all = vertices(edgesGeometry(120, { from: 0.8, to: 3, width: 0.06 }));
    const onTheEdge = all.filter(({ alpha }) => alpha > 0);

    expect(onTheEdge.length).toBeGreaterThanOrEqual(4);
    for (const { off } of onTheEdge) expect(Math.abs(off)).toBeCloseTo(60, 6);
    expect(new Set(onTheEdge.map(({ off }) => Math.sign(off)))).toEqual(new Set([-1, 1]));
    expect(Math.min(...all.map(({ far }) => far))).toBeGreaterThan(0.79);
    expect(Math.max(...all.map(({ far }) => far))).toBeCloseTo(3, 2);
    // It fades out rather than ends.
    expect(all.filter(({ far }) => far > 2.99).every(({ alpha }) => alpha === 0)).toBe(true);
  });
});
