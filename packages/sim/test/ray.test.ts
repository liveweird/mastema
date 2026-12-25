import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type Box, createRay, type Point } from '../src';
import { entersBody } from '../src/projectiles/flight';
import { between, points, RUNS } from './fixtures';

const at = (x: number, y: number, z: number): Point => ({ x, y, z });
const PILLAR: Box = { centre: at(0, 1, 0), size: at(1, 2, 1) };
const inside = ({ x, y, z }: Point, { centre, size }: Box): boolean =>
  Math.abs(x - centre.x) < size.x / 2 &&
  Math.abs(y - centre.y) < size.y / 2 &&
  Math.abs(z - centre.z) < size.z / 2;
const along = (from: Point, to: Point, share: number): Point =>
  at(
    from.x + (to.x - from.x) * share,
    from.y + (to.y - from.y) * share,
    from.z + (to.z - from.z) * share,
  );

describe('a ray', () => {
  const ray = createRay([PILLAR]);

  it('says how far it gets, from 0 to 1', () => {
    expect(ray(at(-2.5, 1, 0), at(1.5, 1, 0))).toBe(0.5);
    expect(ray(at(0, 4, 0), at(0, 0, 0))).toBe(0.5);
  });

  it('is stopped at once where it starts inside, and by nothing behind it or beyond its end', () => {
    expect(ray(at(0, 1, 0), at(5, 1, 0))).toBe(0);
    expect(ray(at(1, 1, 0), at(5, 1, 0))).toBe(Infinity);
    expect(ray(at(-3, 1, 0), at(-0.6, 1, 0))).toBe(Infinity);
  });

  it('may run along a face and touch an edge', () => {
    expect(ray(at(-3, 1, 0.5), at(3, 1, 0.5))).toBe(Infinity);
    expect(ray(at(-1.5, 1, 0.5), at(0.5, 1, -1.5))).toBe(Infinity);
    expect(ray(at(-1.5, 1, 0.6), at(0.5, 1, -1.4))).toBeLessThan(1);
  });

  it('stops at the first of several, however they are listed', () => {
    const far: Box = { centre: at(4, 1, 0), size: at(1, 2, 1) };
    for (const boxes of [
      [PILLAR, far],
      [far, PILLAR],
    ])
      expect(createRay(boxes)(at(-2, 1, 0), at(6, 1, 0))).toBeCloseTo(1.5 / 8, 12);
  });

  it('is in no box before where it stops, and is in one just after', async () => {
    const boxes = fc.record({
      centre: points,
      size: fc.record({ x: between(0.2, 6), y: between(0.2, 6), z: between(0.2, 6) }),
    });
    let met = 0;
    await fc.assert(
      fc.property(boxes, points, points, between(0, 1), (box, from, off, share) => {
        // Towards the box, or it would mostly miss.
        const { x, y, z } = box.centre;
        const to = at(x + off.x / 2, y + off.y / 2, z + off.z / 2);
        const stops = createRay([box])(from, to);
        if (inside(along(from, to, share), box) && share < stops - 1e-9)
          expect.fail('it is inside');
        if (stops <= 0 || stops > 0.99) return;
        met += 1;
        // The way in is not always 1e-6 deep, so a corner that it only cuts is left out.
        const deep = along(from, to, stops + 1e-9);
        const near = { ...box, size: at(box.size.x + 1e-6, box.size.y + 1e-6, box.size.z + 1e-6) };
        if (!inside(deep, near)) expect.fail('it stops in the open');
      }),
      { ...RUNS, numRuns: 2000 },
    );
    expect(met).toBeGreaterThan(100);
  });
});

describe('a line that meets a body', () => {
  const BODY = { radius: 0.5, height: 2 };
  const feet = at(0, 1, 0);
  const enters = (from: Point, to: Point) => entersBody(from, to, feet, BODY);

  it('enters it at its side, its head or its feet', () => {
    expect(enters(at(-2.5, 2, 0), at(1.5, 2, 0))).toBe(0.5);
    expect(enters(at(0, 5, 0), at(0, 1, 0))).toBe(0.5);
    expect(enters(at(0, 0, 0), at(0, 2, 0))).toBe(0.5);
    expect(enters(at(0, 2, 0), at(9, 2, 0))).toBe(0);
  });

  it('passes over it, under it and beside it', () => {
    for (const y of [0.9, 1, 3, 3.1]) expect(enters(at(-3, y, 0), at(3, y, 0))).toBe(Infinity);
    expect(enters(at(-3, 2, 0.5), at(3, 2, 0.5))).toBe(Infinity);
    expect(enters(at(-3, 2, 0.49), at(3, 2, 0.49))).toBeLessThan(1);
    expect(enters(at(0.5, 5, 0), at(0.5, 0, 0))).toBe(Infinity);
    // It would come down on the floor behind him.
    expect(enters(at(-3, 4, 0), at(1, 2.9, 0))).toBe(Infinity);
  });
});
