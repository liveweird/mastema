import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type Box, type Waypoint, WAYPOINTS } from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import { between, RUNS } from '../fixtures';
import {
  at,
  box,
  BRUTE,
  canStand,
  GOBLIN,
  lengthOf,
  lineOf,
  pathsIn,
  ring,
  stoppedLegs,
} from './scenes';

const MANY = { ...RUNS, numRuns: 500 };

/**
 * A floor far past every place that is asked of, as a room has one. Without it a low box would stand
 * in a void, and one who was on it could not step off.
 */
const FLOOR = box(-48, 48, -48, 48, -0.3, 0);
/** Boxes of all kinds: thin and broad, overlapping, too low and too high to be in the way. */
const boxes: fc.Arbitrary<Box[]> = fc
  .array(
    fc
      .record({
        x: between(-4, 4),
        z: between(-4, 4),
        long: between(0.05, 4),
        wide: between(0.05, 1),
        across: fc.boolean(),
        low: fc.constantFrom(0, 0, 0, 0, 1.5),
        high: fc.constantFrom(2, 2, 2, 2, 0.2),
      })
      .map(({ x, z, long, wide, across, low, high }) => {
        const sizeX = across ? wide : long;
        const sizeZ = across ? long : wide;
        return box(x, x + sizeX, z, z + sizeZ, low, low + high);
      }),
    { maxLength: 14 },
  )
  .map((some) => [...some, FLOOR]);
const points = fc.record({ x: between(-5, 5), z: between(-5, 5) }).map(({ x, z }) => at(x, z));
const bodies = fc.constantFrom(GOBLIN, BRUTE);
const questions = fc.record({ boxes, body: bodies, from: points, to: points });

const PILLAR = box(-0.5, 0.5, -0.5, 0.5);
/**
 * Two posts that leave a wide body one free cell between them, joined to no other: a pocket. It can
 * walk out of it. `x` moves them along x.
 */
const posts = (x: number) => [box(x - 2, x - 0.4, -2, -0.45), box(x + 0.4, x + 2, 0.45, 2)];
/** A floor at 0 from x, z = -`half` to `half`. */
const ground = (half: number) => box(-half, half, -half, half, -0.3, 0);
/** A wall across x = 0, with a gap of 1 m in it at z = 0. */
const GAP = [box(-0.25, 0.25, -6, -0.5), box(-0.25, 0.25, 0.5, 4)];

describe('a route', () => {
  it('is the goal alone where the straight way is clear', () => {
    const paths = pathsIn([PILLAR], GOBLIN);

    expect(lineOf(paths, GOBLIN, at(-3, 2), at(3, 2))).toEqual([at(-3, 2), at(3, 2)].map(onFloor));
  });

  it('is the goal alone in a world with no boxes, and with only a floor', () => {
    for (const world of [[], [box(-10, 10, -10, 10, -0.3, 0)]]) {
      expect(lineOf(pathsIn(world, GOBLIN), GOBLIN, at(-30, 0), at(3, 2))).toHaveLength(2);
    }
  });

  it('goes round what is in the way, by not much more than it must', () => {
    const line = lineOf(pathsIn([PILLAR], GOBLIN), GOBLIN, at(-3, 0), at(3, 0));

    expect(line?.length).toBeGreaterThan(2);
    expect(line?.at(-1)).toEqual(onFloor(at(3, 0)));
    expect(stoppedLegs(new FakeWorld([PILLAR]), GOBLIN, line ?? [])).toEqual([]);
    expect(lengthOf(line ?? [])).toBeLessThan(6.6);
  });

  it('goes round the outermost box, where there is nothing beyond it', () => {
    const wall = [box(-0.25, 0.25, -3, 3)];
    const line = lineOf(pathsIn(wall, BRUTE), BRUTE, at(-2, 0), at(2, 0));

    expect(lengthOf(line ?? [])).toBeLessThan(10);
    expect(stoppedLegs(new FakeWorld(wall), BRUTE, line ?? [])).toEqual([]);
  });

  it('leads from and to places far outside all boxes', () => {
    const line = lineOf(pathsIn([PILLAR], GOBLIN), GOBLIN, at(-40, -40), at(40, 40));

    expect(line?.at(-1)).toEqual(onFloor(at(40, 40)));
    expect(stoppedLegs(new FakeWorld([PILLAR]), GOBLIN, line ?? [])).toEqual([]);
  });

  it('ends at a place against a wall, where a body can stand but no cell is free', () => {
    const goal = at(-0.815, 0);
    const line = lineOf(pathsIn([PILLAR], GOBLIN), GOBLIN, at(3, 0), goal);

    expect(line?.at(-1)).toEqual(onFloor(goal));
    expect(stoppedLegs(new FakeWorld([PILLAR]), GOBLIN, line ?? [])).toEqual([]);
  });

  it('ends at the nearest free cell when nobody can stand at the goal', () => {
    const line = lineOf(pathsIn([PILLAR], GOBLIN), GOBLIN, at(-3, 0.1), at(-0.45, 0.1));

    expect(line?.at(-1)).toEqual({ x: -0.875, y: 0, z: 0.125 });
  });

  it('leaves a place where nobody can stand by the nearest free cell', () => {
    const line = lineOf(pathsIn([PILLAR], GOBLIN), GOBLIN, at(-0.45, 0.1), at(-3, 0.1));

    expect(line?.[1]).toEqual({ x: -0.875, y: 0, z: 0.125 });
    expect(line?.at(-1)).toEqual(onFloor(at(-3, 0.1)));
  });

  it('never leads through a wall from a place that is nearer to it than a body comes', () => {
    const walled = ring(0, 0, 2);
    const paths = pathsIn(walled, BRUTE);
    // 1 mm nearer to the outer face than the body can stand.
    const against = at(-3.059, -1);

    expect(paths.route(BRUTE.radius, against, at(-1, -1), [])).toBe(0);
    expect(paths.route(BRUTE.radius, at(-1, -1), against, [])).toBe(0);
  });

  it('leads out of and into a pocket of the grid that the body can walk out of', () => {
    // Two posts that leave the wide body one free cell between them, joined to no other.
    const world = new FakeWorld(posts(0));
    const paths = pathsIn(posts(0), BRUTE);
    const inPocket = at(0.125, -0.125);
    const behind = at(-2.5, -2.5);

    for (const [from, to] of [
      [inPocket, behind],
      [behind, inPocket],
    ] as const) {
      const line = lineOf(paths, BRUTE, from, to);

      expect(line?.at(-1)).toEqual(onFloor(to));
      expect(stoppedLegs(world, BRUTE, line ?? [])).toEqual([]);
    }
  });

  it('leads to a place where nobody can stand, though the cell nearest to it is a pocket', () => {
    const world = new FakeWorld(posts(0));
    const paths = pathsIn(posts(0), BRUTE);
    const open = at(-2.5, -2.5);
    const beside = at(0, -0.16);
    expect(canStand(world, BRUTE, beside)).toBe(false);

    for (const [from, to] of [
      [open, beside],
      [beside, open],
    ] as const) {
      const line = lineOf(paths, BRUTE, from, to);

      expect(line).not.toBeNull();
      // The leg from or to the place where nobody stands is stopped there.
      const walked = (line ?? []).filter((point) => canStand(world, BRUTE, at(point.x, point.z)));
      expect(stoppedLegs(world, BRUTE, walked)).toEqual([]);
    }
  });

  it('leads from one pocket to another when the body can walk out of both', () => {
    // On a floor, or the tops of the posts would be all the ground there is.
    const boxes = [ground(20), ...posts(0), ...posts(8)];
    const world = new FakeWorld(boxes);
    const paths = pathsIn(boxes, BRUTE);

    for (const [from, to] of [
      [at(0.125, -0.125), at(8.125, -0.125)],
      [at(8.125, -0.125), at(0.125, -0.125)],
    ] as const) {
      const line = lineOf(paths, BRUTE, from, to);

      expect(line?.at(-1)).toEqual(onFloor(to));
      expect(stoppedLegs(world, BRUTE, line ?? [])).toEqual([]);
    }
  });

  // In a dungeon the space outside the rooms is the largest part of the grid, and it is over nothing.
  it('takes the floor for the open floor, not a larger space over nothing', () => {
    // Walls about a floor with two pockets, and a box far off that makes the outside larger still.
    const boxes = [
      ground(6),
      ...ring(0, 0, 5.5),
      ...posts(-2.5),
      ...posts(2.5),
      box(40, 41, -10, 10),
    ];
    const world = new FakeWorld(boxes);
    const paths = pathsIn(boxes, BRUTE);
    const from = at(-2.375, -0.125);
    const to = at(2.625, -0.125);

    const line = lineOf(paths, BRUTE, from, to);

    expect(line?.at(-1)).toEqual(onFloor(to));
    expect(stoppedLegs(world, BRUTE, line ?? [])).toEqual([]);
  });

  it('takes no walled-in floor for a pocket, for nobody walks out of it', () => {
    // The floor outside is the larger part, with the far box.
    const paths = pathsIn([...ring(0, 0, 2), box(8, 9, -5, 5)], GOBLIN);
    // Nearer to the inner face of the wall than the body comes.
    const line = lineOf(paths, GOBLIN, at(0, 0), at(1.8, 0));

    expect(line?.at(-1)?.x).toBeLessThan(2);
  });

  it('gives a body that has arrived one waypoint, where it is, and never 0', () => {
    const paths = pathsIn([PILLAR], GOBLIN);
    /** Nobody can stand here: the way ends at the nearest free cell. */
    const inside = at(-0.45, 0.1);
    const end = lineOf(paths, GOBLIN, at(-3, 0.1), inside)?.at(-1) ?? onFloor(inside);
    const out: Waypoint[] = [];

    expect(paths.route(GOBLIN.radius, at(end.x, end.z), inside, out)).toBe(1);
    expect(out[0]).toEqual(end);
    // A place against a wall, where the body stands, though no cell there is free.
    const against = at(-0.815, 0);
    expect(paths.route(GOBLIN.radius, against, against, out)).toBe(1);
    expect(out[0]).toEqual(onFloor(against));
  });

  it('pulls no leg nearer to a corner than the radius and 5 cm', () => {
    const paths = pathsIn([PILLAR], GOBLIN);

    // Pulled with less to spare, each of these would pass the pillar 2 cm nearer.
    for (const [from, to] of [
      [at(-3, 0), at(3, 0)],
      [at(2.6, 0.3), at(-1.9, -0.8)],
      [at(0.7, 2.3), at(-0.8, -1.5)],
      [at(-1.8, -0.7), at(1.6, -0.8)],
    ] as const) {
      const line = lineOf(paths, GOBLIN, from, to) ?? [];

      expect(line.length).toBeGreaterThan(2);
      expect(nearestTo(PILLAR, line)).toBeGreaterThanOrEqual(GOBLIN.radius + 0.05 - 1e-9);
    }
  });

  it('writes no more than 16 waypoints, the first of the way', () => {
    // A long snake of walls, each open at the other end, and closed all round.
    const snake = Array.from({ length: 24 }, (_, wall) =>
      wall % 2 === 0 ? box(wall, wall + 0.2, -6, 2) : box(wall, wall + 0.2, -2, 6),
    ).concat(
      box(-1.5, 25.5, -6.5, -6),
      box(-1.5, 25.5, 6, 6.5),
      box(-1.5, -1, -6.5, 6.5),
      box(25, 25.5, -6.5, 6.5),
    );
    const paths = pathsIn(snake, GOBLIN);
    const out: Waypoint[] = [];

    expect(paths.route(GOBLIN.radius, at(-0.5, 0), at(23.6, 0), out)).toBe(WAYPOINTS);
    expect(out).toHaveLength(WAYPOINTS);
    expect(stoppedLegs(new FakeWorld(snake), GOBLIN, [at(-0.5, 0), ...out])).toEqual([]);
    expect(out.at(-1)?.x).toBeLessThan(23);
  });

  it('writes over the points that the caller already has', () => {
    const paths = pathsIn([PILLAR], GOBLIN);
    const first = { x: 9, y: 9, z: 9 };
    const out = [first];

    expect(paths.route(GOBLIN.radius, at(-3, 2), at(3, 2), out)).toBe(1);
    expect(out[0]).toBe(first);
    expect(first).toEqual({ x: 3, y: 0, z: 2 });
  });

  it('is refused for a radius that the paths were not made for', () => {
    expect(() => pathsIn([PILLAR], GOBLIN).route(0.4, at(-3, 0), at(3, 0), [])).toThrow('0.4');
  });

  it('keeps the height of the tallest body of a radius', () => {
    // A beam that a short body walks under.
    const beam = [box(-0.25, 0.25, -3, 3, 1.5, 2)];
    const short = { radius: 0.3, height: 1.2 };
    const tall = { radius: 0.3, height: 1.8 };

    expect(lineOf(pathsIn(beam, short), short, at(-2, 0), at(2, 0))).toHaveLength(2);
    for (const paths of [pathsIn(beam, short, tall), pathsIn(beam, tall, short)]) {
      expect(lineOf(paths, short, at(-2, 0), at(2, 0))?.length).toBeGreaterThan(2);
    }
  });
});

describe('the properties of a route', () => {
  it('no leg of a route is stopped by the sweep', async () => {
    await fc.assert(
      fc.property(questions, ({ boxes, body, from, to }) => {
        const world = new FakeWorld(boxes);
        const line = lineOf(pathsIn(boxes, body), body, from, to);
        if (!line) return;
        // A leg from or to a place where nobody can stand is stopped there, whatever the way.
        if (!canStand(world, body, from)) line.shift();
        const last = line.at(-1) ?? from;
        expect(canStand(world, body, at(last.x, last.z))).toBe(true);
        expect(stoppedLegs(world, body, line)).toEqual([]);
      }),
      MANY,
    );
  });

  it('the same question gives the same route', async () => {
    await fc.assert(
      fc.property(questions, points, points, ({ boxes, body, from, to }, other, another) => {
        const paths = pathsIn(boxes, body);
        const first = lineOf(paths, body, from, to);
        lineOf(paths, body, other, another);

        expect(lineOf(paths, body, from, to)).toEqual(first);
        expect(lineOf(pathsIn([...boxes].reverse(), body), body, from, to)).toEqual(first);
      }),
      MANY,
    );
  });

  it('a route back is as long as the route there', async () => {
    await fc.assert(
      fc.property(questions, ({ boxes, body, from, to }) => {
        const world = new FakeWorld(boxes);
        fc.pre(canStand(world, body, from) && canStand(world, body, to));
        const paths = pathsIn(boxes, body);
        const there = lineOf(paths, body, from, to);
        const back = lineOf(paths, body, to, from);

        expect(back === null).toBe(there === null);
        expect(lengthOf(back ?? [])).toBeCloseTo(lengthOf(there ?? []), 9);
      }),
      MANY,
    );
  });

  it('a walled-in goal gives 0', async () => {
    const inside = fc.record({ x: between(-1, 1), z: between(-1, 1) });
    const outside = fc
      .record({ x: between(-8, 8), z: between(-8, 8) })
      .filter(({ x, z }) => Math.max(Math.abs(x), Math.abs(z)) > 2.6);

    await fc.assert(
      fc.property(inside, outside, boxes, bodies, (goal, start, more, body) => {
        // Nothing may lie on the walls' inner side and cover the goal, so the rest is far away.
        const rest = more.map(({ centre, size }) => ({
          centre: { ...centre, x: centre.x + 20 },
          size,
        }));
        const paths = pathsIn([...ring(0, 0, 2), ...rest], body);

        expect(paths.route(body.radius, at(start.x, start.z), at(goal.x, goal.z), [])).toBe(0);
        expect(paths.route(body.radius, at(goal.x, goal.z), at(start.x, start.z), [])).toBe(0);
      }),
      MANY,
    );
  });

  it('a wider body never finds a way where a narrower one finds none', async () => {
    await fc.assert(
      fc.property(boxes, points, points, (boxes, from, to) => {
        const world = new FakeWorld(boxes);
        fc.pre(canStand(world, BRUTE, from) && canStand(world, BRUTE, to));
        const paths = pathsIn(boxes, GOBLIN, BRUTE);
        fc.pre(paths.route(BRUTE.radius, from, to, []) > 0);

        expect(paths.route(GOBLIN.radius, from, to, [])).toBeGreaterThan(0);
      }),
      MANY,
    );
  });

  it('sends a wider body round a gap that a narrower one goes through', () => {
    const paths = pathsIn(GAP, GOBLIN, BRUTE);
    const narrow = lineOf(paths, GOBLIN, at(-2, 0.1), at(2, -0.1));
    const wide = lineOf(paths, BRUTE, at(-2, 0.1), at(2, -0.1));

    expect(lengthOf(narrow ?? [])).toBeLessThan(4.1);
    expect(lengthOf(wide ?? [])).toBeGreaterThan(8);
    expect(stoppedLegs(new FakeWorld(GAP), BRUTE, wide ?? [])).toEqual([]);
  });
});

/** How near the legs of a way come to the box, on the floor. */
function nearestTo({ centre, size }: Box, line: readonly Waypoint[]): number {
  let nearest = Infinity;
  line.slice(1).forEach((to, leg) => {
    const from = line[leg] ?? to;
    // Sampled every millimetre or so, which is near enough for legs of a few metres.
    for (let step = 0; step <= 4000; step += 1) {
      const x = from.x + ((to.x - from.x) * step) / 4000;
      const z = from.z + ((to.z - from.z) * step) / 4000;
      const dx = Math.max(Math.abs(x - centre.x) - size.x / 2, 0);
      const dz = Math.max(Math.abs(z - centre.z) - size.z / 2, 0);
      nearest = Math.min(nearest, Math.sqrt(dx * dx + dz * dz));
    }
  });
  return nearest;
}

/** A place as a waypoint states it. */
function onFloor({ x, z }: { x: number; z: number }): Waypoint {
  return { x, y: 0, z };
}
