import { describe, expect, it } from 'vitest';

import {
  type Body,
  type Box,
  createGround,
  createSweep,
  type Point,
  STEP,
  type SweepHit,
} from '../src';
import { createRng, type Rng } from '../src/rng';
import { FakeWorld } from '../src/testing/fake-world';
import { groundAllBoxes } from './reference/all-boxes';

const at = (x: number, y: number, z: number): Point => ({ x, y, z });
/** A box by its ends along each axis. */
const box = (min: Point, max: Point): Box => ({
  centre: at((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2),
  size: at(max.x - min.x, max.y - min.y, max.z - min.z),
});
/** A slab whose top is exactly `top`: its centre and its size halve one number. */
const slab = (top: number, half = 5): Box => ({
  centre: at(0, top / 2, 0),
  size: at(2 * half, Math.abs(top), 2 * half),
});

const NONE = -Infinity;
const BODY: Body = { radius: 0.3, height: 1.2 };

/** Asks a world of these boxes, and of the same in the other order: the answer is one. */
function under(boxes: readonly Box[], radius: number, place: Point): number {
  const answer = createGround(boxes)(radius, place);
  expect(createGround(boxes.toReversed())(radius, place)).toBe(answer);
  return answer;
}

describe('the ground', () => {
  const floor = box(at(-10, -0.3, -10), at(10, 0, 10));

  it('on one floor it gives the top of that floor', () => {
    const pit = box(at(-10, -2.3, -10), at(10, -2, 10));

    for (const radius of [0, 0.55]) {
      for (const place of [at(0, 0, 0), at(9.9, 0, -9.9), at(-7, 0, 3)]) {
        expect(under([floor], radius, place)).toBe(0);
        expect(under([pit], radius, at(place.x, -2, place.z))).toBe(-2);
      }
      expect(under([floor], radius, at(12, 0, 0))).toBe(NONE);
      expect(under([], radius, at(0, 0, 0))).toBe(NONE);
    }
  });

  it('gives a floor however far below the feet', () => {
    const deep = box(at(-1, -41, -1), at(1, -40, 1));

    expect(under([deep], 0, at(0, 0, 0))).toBe(-40);
    expect(under([floor, deep], 0, at(0, 100, 0))).toBe(0);
  });

  it('it gives the higher of two tops within a step, and not one that is higher', () => {
    const boxes = [floor, slab(0.2), slab(0.3), slab(0.9)];

    expect(under(boxes, 0, at(0, 0, 0))).toBe(0.3);
    expect(under(boxes, 0, at(0, -0.05, 0))).toBe(0.2);
    expect(under(boxes, 0, at(0, 0.7, 0))).toBe(0.9);
    expect(under([slab(0.9)], 0, at(0, 0, 0))).toBe(NONE);
  });

  it('gives the one top of two boxes that are as high', () => {
    const left = box(at(-1, 0, -1), at(0.05, 0.25, 1));
    const right = box(at(0, -1, -1), at(1, 0.25, 1));

    expect(under([left, right], 0, at(0.02, 0, 0))).toBe(0.25);
  });

  it('under a gallery it gives the floor, on it the gallery', () => {
    const gallery = box(at(-3, 2.7, -3), at(3, 3, 3));

    expect(under([floor, gallery], 0.55, at(0, 0, 0))).toBe(0);
    expect(under([floor, gallery], 0.55, at(0, 3, 0))).toBe(3);
    // A ceiling alone is nothing to stand on.
    expect(under([gallery], 0.55, at(0, 0, 0))).toBe(NONE);
  });

  it('counts a top exactly a step above the feet, and not one higher', () => {
    expect(under([slab(STEP)], 0, at(0, 0, 0))).toBe(STEP);
    expect(under([slab(STEP + 1e-8)], 0, at(0, 0, 0))).toBe(NONE);
    expect(under([slab(1.25)], 0, at(0, 1.25 - STEP, 0))).toBe(1.25);
  });

  // 0.6 + 0.3 is a hair under 0.9 in binary. A step of 30 cm is a step at every height all the same,
  // and the sweep says the same of such a box: it is under the feet and does not stop the body.
  it('counts a step of 30 cm at every height, whatever the rounding, as the sweep does', () => {
    const feet = at(0, 0.6, 0);
    const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };

    expect(0.9 > 0.6 + STEP).toBe(true);
    expect(under([slab(0.9)], 0, feet)).toBe(0.9);
    expect(createSweep([slab(0.9)])(BODY, feet, feet, hit)).toBe(false);
    for (let tenths = -20; tenths <= 100; tenths += 1) {
      const floor = tenths / 10;
      const top = (tenths + 3) / 10;
      const only = box(at(-1, floor - 1, -1), at(1, top, 1));
      expect(under([only], 0, at(0, floor, 0)), String(floor)).toBeCloseTo(top, 12);
    }
    expect(under([slab(0.91)], 0, feet)).toBe(NONE);
    expect(createSweep([slab(0.91)])(BODY, feet, feet, hit)).toBe(true);
  });

  it('gives every tread of a stair of 12.5 cm to the last bit', () => {
    // Each overlaps the next by 5 cm and is solid down to the stair's foot.
    const stair = Array.from({ length: 24 }, (_, step) =>
      box(at(step * 0.3, 0, -1), at((step + 1) * 0.3 + 0.05, (step + 1) * 0.125, 1)),
    );

    for (const [step] of stair.entries()) {
      const top = (step + 1) * 0.125;
      const middle = at(step * 0.3 + 0.15, top, 0);
      expect(under(stair, 0, middle)).toBe(top);
      // From the tread below, and from two below: 25 cm is within a step.
      expect(under(stair, 0, { ...middle, y: top - 0.125 })).toBe(top);
      expect(under(stair, 0, { ...middle, y: top - 0.25 })).toBe(top);
      expect(under(stair, 0, { ...middle, y: top - 0.375 })).toBe(NONE);
    }
    // A disc that lies over several gets the highest within a step, not the highest.
    expect(under(stair, 1, at(0.75, 0.375, 0))).toBe(0.625);
  });

  it('beside a box a disc is carried and a point is not', () => {
    const ledge = box(at(0, 0, 0), at(1, 0.25, 1));
    const beside = at(-0.2, 0.25, 0.5);

    expect(under([ledge], 0, beside)).toBe(NONE);
    expect(under([ledge], 0.1, beside)).toBe(NONE);
    expect(under([ledge], 0.3, beside)).toBe(0.25);
  });

  // With these numbers `centre + size / 2` lies outside the face by rounding.
  const narrow: Box = { centre: at(5, 0, 0.5), size: at(0.3, 0.5, 0.3) };
  const east = narrow.centre.x + narrow.size.x / 2;
  const west = narrow.centre.x - narrow.size.x / 2;
  const south = narrow.centre.z + narrow.size.z / 2;
  const north = narrow.centre.z - narrow.size.z / 2;

  it('counts the border of a footprint, on every side and corner, whatever the rounding', () => {
    for (const x of [west, 5, east]) {
      for (const z of [north, 0.5, south]) expect(under([narrow], 0, at(x, 0, z))).toBe(0.25);
    }
    expect(under([narrow], 0, at(east + 1e-6, 0, 0.5))).toBe(NONE);
    expect(under([narrow], 0, at(west - 1e-6, 0, 0.5))).toBe(NONE);
    expect(under([narrow], 0, at(5, 0, south + 1e-6))).toBe(NONE);
    expect(under([narrow], 0, at(5, 0, north - 1e-6))).toBe(NONE);
  });

  it('carries a disc that only touches an edge or a corner', () => {
    for (const radius of [0.3, 0.4, 0.45, 0.55]) {
      expect(under([narrow], radius, at(east + radius, 0, 0.5))).toBe(0.25);
      expect(under([narrow], radius, at(5, 0, north - radius))).toBe(0.25);
      const corner = at(east + radius * 0.6, 0, south + radius * 0.8);
      expect(under([narrow], radius, corner)).toBe(0.25);
      expect(under([narrow], radius, at(east + radius + 1e-6, 0, 0.5))).toBe(NONE);
      expect(under([narrow], radius, at(corner.x + 1e-6, 0, corner.z))).toBe(NONE);
    }
  });

  it('has no gap on the seam of two boxes that overlap by 5 cm', () => {
    const low = box(at(0, -1, 0), at(2, 0, 1));
    const high = box(at(1.95, -1, 0), at(4, 0.125, 1));

    for (let x = 1.9; x <= 2.1; x += 0.0005) {
      expect(under([low, high], 0, at(x, 0, 0.5))).toBe(x < 1.9499999 ? 0 : 0.125);
    }
    expect(under([low, high], 0, at(1.95, 0, 0.5))).toBe(0.125);
    expect(under([low, high], 0, at(2, 0, 0.5))).toBe(0.125);
  });

  it('finds a box in the next cell of the grid that the disc only touches', () => {
    // Cells are 2 m, and the far box sets where they begin: this one starts on a border of them.
    const boxes = [box(at(2, -1, 0), at(3, 0, 1)), box(at(-4, -1, 0), at(-3, 0, 1))];
    for (const radius of [0, 0.45]) {
      expect(under(boxes, radius, at(2 - radius - 1e-12, 0, 0.5))).toBe(0);
    }
  });
});

/**
 * Feet, and a top about a step above them: at it, one bit off it, a decimal that rounding may put on
 * either side of it, or anywhere.
 */
function heights(rng: Rng): { feet: number; top: number } {
  const hundredths = Math.floor(rng.next() * 600) - 200;
  const feet = hundredths / 100;
  const way = rng.next();
  if (way < 0.25) return { feet, top: feet + STEP };
  if (way < 0.4) {
    // About the step itself, and about the allowance for rounding past it.
    const past = rng.next() < 0.5 ? 0 : 1e-9;
    return { feet, top: feet + STEP + past + (rng.next() < 0.5 ? -1 : 1) * 2 ** -50 };
  }
  if (way < 0.65) return { feet, top: (hundredths + 30) / 100 };
  return { feet, top: feet + rng.next() * 2 - 1 };
}

describe('the ground and the sweep, over random boxes and heights', () => {
  it('a box that the sweep stops at is never the ground', () => {
    const rng = createRng(4177);
    const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
    let stopped = 0;
    let stood = 0;
    for (let one = 0; one < 100_000; one += 1) {
      const { feet, top } = heights(rng);
      const only = box(at(0, Math.min(top, feet) - 1, 0), at(2, top, 2));
      const radius = 0.3 + rng.next() * 0.25;
      const from = at(rng.next() * 6 - 2, feet, rng.next() * 6 - 2);
      const to = at(rng.next() * 6 - 2, feet, rng.next() * 6 - 2);
      const sweep = createSweep([only]);
      const ground = createGround([only]);

      if (sweep({ radius, height: 1.8 }, from, to, hit)) {
        stopped += 1;
        const got = Math.max(ground(0, from), ground(radius, from), ground(radius, to));
        if (got !== NONE) expect.fail(JSON.stringify({ only, radius, from, to, got }));
      }
      // Over the box, a body is either in it or has it under its feet: never both, never neither.
      const over = from.x > 0.01 && from.x < 1.99 && from.z > 0.01 && from.z < 1.99;
      if (!over) continue;
      stood += 1;
      const inside = sweep({ radius, height: 1.8 }, from, from, hit);
      const underfoot = ground(0, from) !== NONE;
      if (inside === underfoot) expect.fail(JSON.stringify({ only, from, inside, underfoot }));
    }
    expect(stopped).toBeGreaterThan(5000);
    expect(stood).toBeGreaterThan(5000);
  });
});

const RADII = [0, 0, 0.3, 0.4, 0.45, 0.55, 0.25, 0.5] as const;

/**
 * Random boxes at several heights, and places about them. In half of the scenes all of them lie on a
 * lattice of 25 cm, so that faces lie on cell borders and discs touch exactly.
 */
function scene(rng: Rng, lattice: boolean) {
  const snap = (value: number): number => (lattice ? Math.round(value * 4) / 4 : value);
  const between = (min: number, max: number): number => snap(min + rng.next() * (max - min));
  const pick = <T>(of: readonly T[]): T => {
    const one = of[Math.floor(rng.next() * of.length)];
    if (one === undefined) throw new Error('There is nothing to pick');
    return one;
  };
  /** Half the width of the place that the boxes are in: crowded, a room or a dungeon. */
  const half = pick([3, 8, 30]);
  const boxes = Array.from({ length: 1 + Math.floor(rng.next() * 200) }, () => {
    // Now and then one as wide as a room, as a floor is, which lies in many cells.
    const wide = rng.next() < 0.03;
    const x = between(-half, half);
    const z = between(-half, half);
    const width = Math.max(0.25, between(0.1, wide ? 2 * half : 3));
    const deep = Math.max(0.25, between(0.1, wide ? 2 * half : 3));
    const bottom = pick([-2.3, -0.3, 0, 0, 0, 0.25, 2.7]);
    const top = bottom + pick([0.125, 0.2, 0.3, 0.5, 1, 3]);
    return box(at(x, bottom, z), at(x + width, top, z + deep));
  });

  /** A place anywhere, outside the grid too, or one about a box: at its faces and over it. */
  const place = (radius: number): Point => {
    const y = pick([-2, 0, 0, 0, 0.125, 0.3, 0.6, 3, between(-3, 4)]);
    if (rng.next() < 0.3) {
      return at(between(-half - 5, half + 5), y, between(-half - 5, half + 5));
    }
    const { centre, size } = pick(boxes);
    const beside = (middle: number, length: number): number =>
      rng.next() < 0.4
        ? // A radius off a face, or a hair more or less.
          middle + pick([-1, 1]) * (length / 2 + radius + pick([0, 0, -1e-12, 1e-12, 1e-3]))
        : snap(middle + (rng.next() - 0.5) * (length + 2 * radius + 1));
    return at(beside(centre.x, size.x), y, beside(centre.z, size.z));
  };

  return { boxes, pick, place };
}

/** 600,000 questions, in parts that do not run long. */
const PARTS = Array.from({ length: 12 }, (_, part) => part);
const SCENES = 100;
const ASKED = 500;

describe('over random boxes, the grid answers as all boxes do, to the last bit', () => {
  it.each(PARTS)('the ground through the grid is the ground over all boxes (part %i)', (part) => {
    const rng = createRng(1733 + part);
    let found = 0;
    for (let one = 0; one < SCENES; one += 1) {
      const { boxes, pick, place } = scene(rng, one % 2 === 0);
      const world = new FakeWorld(boxes);
      const all = groundAllBoxes(boxes);
      for (let asked = 0; asked < ASKED; asked += 1) {
        const radius = pick(RADII);
        const where = place(radius);
        const got = world.ground(radius, where);
        const wanted = all(radius, where);
        // `expect` is slow, and there are very many of these.
        if (!Object.is(got, wanted)) {
          expect({ got, radius, where, boxes }).toEqual({ got: wanted, radius, where, boxes });
        }
        if (wanted !== NONE) found += 1;
      }
    }
    // There is ground under many of the places, and none under many.
    expect(found).toBeGreaterThan((SCENES * ASKED) / 5);
    expect(found).toBeLessThan((SCENES * ASKED * 4) / 5);
  });
});
