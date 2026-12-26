import { describe, expect, it } from 'vitest';

import { type Body, type Box, createNear, createSweep, type Point, type SweepHit } from '../src';
import { createRng, type Rng } from '../src/rng';
import { held } from './reference/compare';

const at = (x: number, y: number, z: number): Point => ({ x, y, z });
/** A box by its ends along each axis. */
const box = (min: Point, max: Point): Box => ({
  centre: at((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2),
  size: at(max.x - min.x, max.y - min.y, max.z - min.z),
});

/** The indices that a question finds, in the order found. */
function find(boxes: readonly Box[], from: Point, to: Point, grow = 0): number[] {
  const near = createNear(boxes);
  const count = near.find(from, to, grow);
  // By the count, so that one given twice shows.
  return Array.from({ length: count }, (_, place) => near.found[place] ?? NaN);
}

describe('the near grid', () => {
  const floor = box(at(-10, -0.3, -10), at(10, 0, 10));
  const east = box(at(6, 0, 0), at(7, 3, 1));
  const west = box(at(-7, 0, 0), at(-6, 3, 1));

  it('gives a box that lies in many cells once', () => {
    expect(find([floor], at(-10, 0, -10), at(10, 0, 10))).toEqual([0]);
  });

  it('gives what is about the rectangle, grown on every side, and leaves what is far', () => {
    const boxes = [east, west];

    expect(find(boxes, at(5, 0, 0), at(5, 0, 0), 1)).toEqual([0]);
    expect(find(boxes, at(-5, 0, 0), at(-5, 0, 0), 1)).toEqual([1]);
    expect(find(boxes, at(0, 0, 0), at(0, 0, 0), 1)).toEqual([]);
    // Either end first.
    for (const [from, to] of [
      [at(-5.5, 0, 0), at(6.5, 0, 0)],
      [at(6.5, 0, 0), at(-5.5, 0, 0)],
    ] as const) {
      expect(find(boxes, from, to, 0.5).sort()).toEqual([0, 1]);
    }
  });

  // Both sides of a cell border: cells are 2 m, and a border lies at every even place.
  it.each([-2, 0, 2, 4])('gives a box whose face is at %f to a place on that face', (border) => {
    const far = box(at(-9, 0, -9), at(-8, 1, -8));
    for (const touching of [
      box(at(border - 1, 0, 0), at(border, 1, 1)),
      box(at(border, 0, 0), at(border + 1, 1, 1)),
    ]) {
      expect(find([far, touching], at(border, 0, 0.5), at(border, 0, 0.5))).toContain(1);
    }
    for (const touching of [
      box(at(0, 0, border - 1), at(1, 1, border)),
      box(at(0, 0, border), at(1, 1, border + 1)),
    ]) {
      expect(find([far, touching], at(0.5, 0, border), at(0.5, 0, border))).toContain(1);
    }
  });

  it('may be asked about places far outside it, and may be empty', () => {
    expect(find([east, west], at(900, 0, -900), at(-900, 0, 900)).sort()).toEqual([0, 1]);
    expect(find([west], at(900, 0, 900), at(950, 0, 950), 1)).toHaveLength(1);
    expect(find([], at(-1, 0, -1), at(1, 0, 1), 1)).toEqual([]);
  });

  it('forgets the last question', () => {
    const near = createNear([east, west]);

    expect(near.find(at(6, 0, 0), at(6, 0, 0), 0)).toBe(1);
    expect(near.find(at(6, 0, 0), at(6, 0, 0), 0)).toBe(1);
    expect(near.find(at(-6, 0, 0), at(-6, 0, 0), 0)).toBe(1);
    expect(near.found[0]).toBe(1);
  });
});

describe('a tie', () => {
  const BODY: Body = { radius: 0.5, height: 1.8 };
  const hit = (): SweepHit => ({ fraction: -1, normalX: 0, normalZ: 0 });

  /**
   * Asks both orders of the list, with the one that the grid reads first named: `low` lies in a cell
   * that is read before the cell of `high`.
   */
  function bothWays(low: Box, high: Box, from: Point, to: Point) {
    return [
      [low, high],
      [high, low],
    ].map((boxes) => {
      const near = createNear(boxes);
      const into = hit();
      expect(createSweep(boxes, near)(BODY, from, to, into)).toBe(true);
      // The sweep has asked, so this is the order it read them in.
      expect(near.found[0]).toBe(boxes.indexOf(low));
      return into;
    });
  }

  it('two boxes met at the same moment give the first of the list, whichever cell is read first', () => {
    // Their corners are met at once, one to each side of the way.
    const low = box(at(3, 0, -1), at(4, 2, -0.25));
    const high = box(at(3, 0, 0.25), at(4, 2, 1));

    const [lowFirst, highFirst] = bothWays(low, high, at(0, 0, 0), at(6, 0, 0));

    expect(lowFirst?.fraction).toBe(highFirst?.fraction);
    expect(lowFirst?.normalZ).toBeGreaterThan(0);
    expect(highFirst?.normalZ).toBeLessThan(0);
  });

  it('a body as deep in two boxes gets the way out of the first of the list', () => {
    const low = box(at(-3, 0, -1), at(-0.25, 2, 1));
    const high = box(at(0.25, 0, -1), at(3, 2, 1));

    const [lowFirst, highFirst] = bothWays(low, high, at(0, 0, 0), at(0, 0, 0));

    expect(lowFirst).toEqual({ fraction: 0, normalX: 1, normalZ: 0 });
    expect(highFirst).toEqual({ fraction: 0, normalX: -1, normalZ: 0 });
  });
});

/** The radii of the game's bodies, and two that fall on the lattice. */
const RADII = [0.3, 0.4, 0.45, 0.55, 0.25, 0.5] as const;

/**
 * Random boxes and places. In half of the scenes all of them lie on a lattice of 25 cm, so that
 * faces lie on cell borders, bodies touch exactly and two boxes are met at the same moment.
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
    const depth = Math.max(0.25, between(0.1, wide ? 2 * half : 3));
    const bottom = pick([0, 0, 0, -0.3, 1.5]);
    const top = bottom + pick([0.2, 0.3, 0.5, 1, 3]);
    return box(at(x, bottom, z), at(x + width, top, z + depth));
  });

  /** A place anywhere, outside the grid too, or one about a box: at its faces and in it. */
  const place = (radius: number, y: number): Point => {
    if (rng.next() < 0.4) {
      return at(between(-half - 5, half + 5), y, between(-half - 5, half + 5));
    }
    const { centre, size } = pick(boxes);
    const beside = (middle: number, length: number): number =>
      rng.next() < 0.3
        ? // A radius off a face, or a hair more or less.
          middle + pick([-1, 1]) * (length / 2 + radius + pick([0, 0, -1e-9, 1e-9, 1e-3]))
        : snap(middle + (rng.next() - 0.5) * (length + 2 * radius + 1));
    return at(beside(centre.x, size.x), y, beside(centre.z, size.z));
  };

  /** From 1 cm to 30 m: a step of a tick more often than a long way. */
  const move = (from: Point): Point => {
    const length = pick([0.35, 0.35, 3, 30]) * rng.next() + 0.01;
    const x = rng.next() - 0.5;
    const z = rng.next() - 0.5;
    const long = Math.sqrt(x * x + z * z) || 1;
    const way = rng.next();
    // Along x or along z, so along faces and along cell borders, or any way at all.
    const alongX = way < 0.15 ? pick([-1, 1]) : way < 0.3 ? 0 : x / long;
    const alongZ = way < 0.15 ? 0 : way < 0.3 ? pick([-1, 1]) : z / long;
    return at(snap(from.x + alongX * length), from.y, snap(from.z + alongZ * length));
  };

  return { boxes, between, pick, place, move };
}

/** 600,000 of each, in parts that do not run long. */
const PARTS = Array.from({ length: 12 }, (_, part) => part);
const SCENES = 100;
const ASKED = 500;

describe('over random boxes, the grid answers as all boxes do, to the last bit', () => {
  it.each(PARTS)('a sweep through the grid is the sweep over all boxes (part %i)', (part) => {
    const rng = createRng(319 + part);
    let stopped = 0;
    let inside = 0;
    for (let one = 0; one < SCENES; one += 1) {
      const { boxes, pick, place, move } = scene(rng, one % 2 === 0);
      const world = held(boxes);
      for (let asked = 0; asked < ASKED; asked += 1) {
        const body = { radius: pick(RADII), height: 1.8 };
        const from = place(body.radius, pick([0, 0, 0, 0.5]));
        world.sweep(body, from, move(from));
      }
      stopped += world.stopped.sweeps;
      inside += world.stopped.inside;
    }
    // The moves do meet the boxes, and some start in one.
    expect(stopped).toBeGreaterThan((SCENES * ASKED) / 4);
    expect(inside).toBeGreaterThan((SCENES * ASKED) / 20);
  });

  it.each(PARTS)('a ray through the grid is the ray over all boxes (part %i)', (part) => {
    const rng = createRng(911 + part);
    let stopped = 0;
    for (let one = 0; one < SCENES; one += 1) {
      const { boxes, between, place, move } = scene(rng, one % 2 === 0);
      const world = held(boxes);
      for (let asked = 0; asked < ASKED; asked += 1) {
        // Radius 0: at faces and edges.
        const from = place(0, between(-0.5, 4));
        const to = move(from);
        world.ray(from, at(to.x, rng.next() < 0.5 ? from.y : between(-0.5, 4), to.z));
      }
      stopped += world.stopped.rays;
    }
    expect(stopped).toBeGreaterThan((SCENES * ASKED) / 4);
  });
});
