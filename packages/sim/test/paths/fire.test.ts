// Ways go round a fire (decision 36 of docs/milestones/m3.md), at the heights at which it burns.
import * as fc from 'fast-check';
import { expect, it } from 'vitest';

import { createPaths, type Point, STEP, type Waypoint } from '../../src';
import { type Fire, reachesHeight } from '../../src/fires';
import { FakeWorld } from '../../src/testing/fake-world';
import { between, RUNS } from '../fixtures';
import { at, box, GOBLIN } from './scenes';

const FIRE = { x: 0, y: 1, z: 0, radius: 0.9, edge: 0.45 };

/** How near to the fire a way comes, in metres. */
function nearest(from: Point, way: readonly Waypoint[]): number {
  let least = Infinity;
  let last: { x: number; z: number } = from;
  for (const next of way) {
    for (let i = 0; i <= 50; i += 1) {
      const x = last.x + ((next.x - last.x) * i) / 50;
      const z = last.z + ((next.z - last.z) * i) / 50;
      least = Math.min(least, Math.sqrt(x * x + z * z));
    }
    last = next;
  }
  return least;
}

const wayThrough = (boxes: Parameters<typeof createPaths>[1], from: Point, to: Point) => {
  const out: Waypoint[] = [];
  const paths = createPaths(new FakeWorld(boxes), boxes, [GOBLIN], [FIRE]);
  out.length = paths.route(GOBLIN.radius, from, to, out);
  return out;
};

it('never leads through a fire, in the open and beside a wall', async () => {
  const wall = box(-3, 3, 1.6, 2);
  let round = 0;
  await fc.assert(
    fc.property(between(0, 360), between(0, 360), fc.boolean(), (a, b, walled) => {
      const on = (degrees: number): Point =>
        at(
          1.4 * Math.cos((degrees * Math.PI) / 180),
          -Math.abs(Math.sin((degrees * Math.PI) / 180)) * 1.4,
        );
      const [from, to] = [on(a), on(b)];
      const way = wayThrough(walled ? [wall] : [], from, to);

      expect(way.at(-1)).toEqual({ x: to.x, y: 0, z: to.z });
      expect(nearest(from, way)).toBeGreaterThan(FIRE.radius);
      if (way.length > 1) round += 1;
    }),
    RUNS,
  );
  expect(round).toBeGreaterThan(20);
});

it('leads out of a fire, and up to its edge for one who stands in it', () => {
  const out = wayThrough([], at(0.2, 0), at(4, 0));
  expect(out.at(-1)).toEqual({ x: 4, y: 0, z: 0 });

  const to = wayThrough([], at(4, 0), at(0.1, 0)).at(-1);
  expect(Math.sqrt((to?.x ?? 0) ** 2 + (to?.z ?? 0) ** 2)).toBeGreaterThan(FIRE.radius);
  expect(to?.x).toBeLessThan(1.4);
});

/** A floor, and over part of it a gallery 3 m up. */
const GALLERY = [box(-8, 8, -5, 5, -0.3, 0), box(-4, 4, -3, 3, 2.7, 3)];

/** Steps of 0.25 m up to a ridge of 1 m across the floor, and down again. */
const RIDGE = [
  box(-8, 8, -5, 5, -0.3, 0),
  ...[1, 2, 3, 4].map((step) => box(-3 + step * 0.5, 3 - step * 0.5, -4, 4, -0.3, step * 0.25)),
];

const stood = (x: number, y: number, z = 0): Point => ({ x, y, z });

function withFire(boxes: typeof GALLERY, fire: Fire) {
  const world = new FakeWorld(boxes);
  const paths = createPaths(world, boxes, [GOBLIN], [fire]);
  const way = (from: Point, to: Point): Waypoint[] => {
    const out: Waypoint[] = [];
    out.length = paths.route(GOBLIN.radius, from, to, out);
    return out;
  };
  return { world, paths, way };
}

/** Whether a body that walks the way is ever in the fire, by the rule that burns it. */
function burnt(world: FakeWorld, fire: Fire, from: Point, way: readonly Waypoint[]): boolean {
  let last = from;
  let y = from.y;
  for (const next of way) {
    for (let i = 0; i <= 200; i += 1) {
      const x = last.x + ((next.x - last.x) * i) / 200;
      const z = last.z + ((next.z - last.z) * i) / 200;
      y = world.ground(0, { x, y: y + STEP / 2, z });
      const near = (x - fire.x) * (x - fire.x) + (z - fire.z) * (z - fire.z);
      if (
        near <= fire.radius * fire.radius &&
        reachesHeight(fire.y, fire.radius, y, GOBLIN.height)
      ) {
        return true;
      }
    }
    last = next;
  }
  return false;
}

it.each([
  // [the floor of the two ends, the height of the flame, whether the way bends]
  [0, 0.9, true],
  [0, 3.9, false],
  [3, 0.9, false],
  [3, 3.9, true],
])('on the floor at %s m, a flame at %s m bends the way: %s', (floor, flame, bends) => {
  const fire = { x: 0, y: flame, z: 0, radius: 0.9, edge: 0.45 };
  const { world, paths, way } = withFire(GALLERY, fire);
  const from = stood(-3, floor);
  const to = stood(3, floor);
  const found = way(from, to);

  expect(found.at(-1)).toEqual(to);
  expect(found.length > 1).toBe(bends);
  expect(burnt(world, fire, from, found)).toBe(false);
  expect(paths.burnsAt(stood(0, floor), GOBLIN.radius)).toBe(bends);
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };
  expect(paths.untilFire(from, to, hit, GOBLIN.radius) < 1).toBe(bends);
});

// The flame reaches nobody at the two ends of the way, and whoever stands on the ridge between them.
it('bends a way round a fire that burns only on the ridge it crosses', () => {
  const fire = { x: 0, y: 2.4, z: 0, radius: 0.9, edge: 0.45 };
  const { world, way } = withFire(RIDGE, fire);
  const from = stood(-6, 0);
  const to = stood(6, 0);
  const found = way(from, to);

  expect(reachesHeight(fire.y, fire.radius, 0, GOBLIN.height)).toBe(false);
  expect(found.at(-1)).toEqual(to);
  expect(found.length).toBeGreaterThan(1);
  expect(burnt(world, fire, from, found)).toBe(false);
});

it('knows a fire at a place in the air by the floor below, and along a way by both its ends', () => {
  const { paths } = withFire(GALLERY, { x: 0, y: 3.9, z: 0, radius: 0.9, edge: 0.45 });
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };

  // A flame over the gallery, such as that of a light: the gallery is what lies below it.
  expect(paths.burnsAt(stood(0, 5), GOBLIN.radius)).toBe(true);
  // Down from the gallery and up to it, the way passes the height of the fire.
  expect(paths.untilFire(stood(-3, 0), stood(3, 3), hit, GOBLIN.radius)).toBeLessThan(1);
  expect(paths.untilFire(stood(-3, 3), stood(3, 0), hit, GOBLIN.radius)).toBeLessThan(1);
});

it('keeps a broad body as far from a fire as it burns it, and nobody else any farther', async () => {
  const broad = { radius: 0.55, height: 2.1 };
  const reach = broad.radius + FIRE.edge;
  expect(reach).toBeGreaterThan(FIRE.radius);
  const paths = createPaths(new FakeWorld([]), [], [GOBLIN, broad], [FIRE]);
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };

  for (const [body, keeps] of [
    [GOBLIN, FIRE.radius],
    [broad, reach],
  ] as const) {
    const out: Waypoint[] = [];
    await fc.assert(
      fc.property(between(-0.4, 0.4), (aside) => {
        const from = at(-4, aside);
        out.length = paths.route(body.radius, from, at(4, aside), out);

        expect(out.length).toBeGreaterThan(1);
        expect(nearest(from, out)).toBeGreaterThan(keeps);
      }),
      RUNS,
    );
    // A straight way past the fire: clear for a body that it does not reach there.
    const past = (z: number): number => paths.untilFire(at(-4, z), at(4, z), hit, body.radius);
    expect(past(keeps + 0.04)).toBeLessThan(1);
    expect(past(keeps + 0.06)).toBe(1);
    expect(paths.burnsAt(at(keeps + 0.04, 0), body.radius)).toBe(true);
    expect(paths.burnsAt(at(keeps + 0.06, 0), body.radius)).toBe(false);
  }
});
