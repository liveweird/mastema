import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createSim, type LightPlacement, lightLevelAt, type Point, type Sim, step } from '../src';
import { FakeWorld } from '../src/testing/fake-world';
import { between, flickering, open, placements, points, RUNS, seeds, source } from './fixtures';

const origin = { x: 0, y: 0, z: 0 };

function at(x: number, y = 0, z = 0): Point {
  return { x, y, z };
}

function simOf(lights: LightPlacement[], seed = 1, ticks = 0): Sim {
  const sim = createSim({ seed, world: open, lights });
  for (let tick = 0; tick < ticks; tick += 1) step(sim);
  return sim;
}

/** The point that lies `distance` from `from`, towards `direction`. */
function along(from: Point, direction: Point, distance: number): Point {
  const length = Math.hypot(direction.x, direction.y, direction.z);
  return {
    x: from.x + (direction.x / length) * distance,
    y: from.y + (direction.y / length) * distance,
    z: from.z + (direction.z / length) * distance,
  };
}

/** Any direction: a point far enough from the origin to aim at. */
const directions = points.filter(({ x, y, z }) => Math.hypot(x, y, z) > 0.001);
/** A light that gives light: lit, and bright enough to measure. */
const shining = fc
  .tuple(placements, between(0.1, 3))
  .map(([light, brightness]): LightPlacement => ({
    ...light,
    lit: true,
    source: { ...light.source, brightness, flicker: { ...light.source.flicker, amount: 0.5 } },
  }));

const ticks = fc.nat(300);
const boxes = fc.array(
  fc.record({
    centre: points,
    size: fc.record({ x: between(0.1, 8), y: between(0.1, 8), z: between(0.1, 8) }),
  }),
  { maxLength: 4 },
);

describe('light level', () => {
  const lamp: LightPlacement = { source: source({ brightness: 0.8 }), position: origin };

  it('falls off from the brightness at the source to 0 at the reach', () => {
    const sim = simOf([lamp]);

    expect(lightLevelAt(sim, origin, open)).toBe(0.8);
    expect(lightLevelAt(sim, at(5), open)).toBeCloseTo(0.8 * 0.5625, 12);
    expect(lightLevelAt(sim, at(0, 0, 7.5), open)).toBeCloseTo(0.8 * 0.19140625, 12);
    expect(lightLevelAt(sim, at(0, 10), open)).toBe(0);
  });

  it('adds up the lights and stops at 1', () => {
    expect(lightLevelAt(simOf([lamp, lamp]), at(5), open)).toBeCloseTo(0.9, 12);
    expect(lightLevelAt(simOf([lamp, lamp]), origin, open)).toBe(1);
  });

  it('counts only lit lights', () => {
    expect(lightLevelAt(simOf([{ ...lamp, lit: false }]), origin, open)).toBe(0);
  });

  it('follows the flicker', () => {
    const sim = simOf([{ source: flickering, position: origin }]);
    const seen = new Set<number>();

    for (let tick = 0; tick < 60; tick += 1) {
      step(sim);
      const level = lightLevelAt(sim, at(5), open);
      expect(level).toBeCloseTo((sim.lights[0]?.brightness ?? 0) * 0.5625, 12);
      seen.add(level);
    }

    expect(seen.size).toBeGreaterThan(30);
  });

  it('never rises with distance', async () => {
    await fc.assert(
      fc.property(
        seeds,
        ticks,
        shining,
        directions,
        between(0, 1.2),
        between(0, 1.2),
        (seed, after, light, direction, a, b) => {
          const sim = simOf([light], seed, after);
          const {
            position,
            source: { reach },
          } = light;
          const near = along(position, direction, reach * Math.min(a, b));
          const far = along(position, direction, reach * Math.max(a, b));

          expect(lightLevelAt(sim, far, open)).toBeLessThanOrEqual(lightLevelAt(sim, near, open));
        },
      ),
      RUNS,
    );
  });

  it('is 0 beyond the reach', async () => {
    await fc.assert(
      fc.property(
        seeds,
        ticks,
        shining,
        directions,
        between(1.000001, 5),
        (seed, after, light, direction, times) => {
          const beyond = along(light.position, direction, light.source.reach * times);

          expect(lightLevelAt(simOf([light], seed, after), beyond, open)).toBe(0);
        },
      ),
      RUNS,
    );
  });

  it('is 0 behind a box', async () => {
    await fc.assert(
      fc.property(
        seeds,
        ticks,
        shining,
        directions,
        between(0.05, 0.95),
        between(0.1, 0.9),
        between(0.01, 5),
        (seed, after, light, direction, distance, share, width) => {
          const {
            position,
            source: { reach },
          } = light;
          const sim = simOf([light], seed, after);
          const point = along(position, direction, reach * distance);
          // Somewhere on the line from the light to the point.
          const centre = along(position, direction, reach * distance * share);
          const wall = new FakeWorld([{ centre, size: { x: width, y: width, z: width } }]);

          expect(lightLevelAt(sim, point, open)).toBeGreaterThan(0);
          expect(lightLevelAt(sim, point, wall)).toBe(0);
        },
      ),
      RUNS,
    );
  });

  it('never drops when a light is added', async () => {
    await fc.assert(
      fc.property(
        seeds,
        ticks,
        fc.array(placements, { maxLength: 4 }),
        placements,
        points,
        boxes,
        (seed, after, lights, extra, point, walls) => {
          const world = new FakeWorld(walls);
          const before = lightLevelAt(simOf(lights, seed, after), point, world);
          const added = lightLevelAt(simOf([...lights, extra], seed, after), point, world);

          expect(added).toBeGreaterThanOrEqual(before);
        },
      ),
      RUNS,
    );
  });

  it('stays between 0 and 1', async () => {
    await fc.assert(
      fc.property(
        seeds,
        ticks,
        fc.array(placements, { maxLength: 8 }),
        points,
        boxes,
        (seed, after, lights, point, walls) => {
          const level = lightLevelAt(simOf(lights, seed, after), point, new FakeWorld(walls));

          expect(level).toBeGreaterThanOrEqual(0);
          expect(level).toBeLessThanOrEqual(1);
        },
      ),
      RUNS,
    );
  });
});

describe('the world of the light', () => {
  it.each(['shut', 'web'] as const)(
    'is the world itself where no door can burn, as beside a %s way',
    (door) => {
      const sim = createSim({
        seed: 1,
        world: new FakeWorld([]),
        lights: [],
        doorways: [
          {
            centre: { x: 0, y: 1.5, z: 0 },
            size: { x: 0.3, y: 3, z: 2 },
            between: [0, 1],
            door,
          },
        ],
      });

      expect(sim.lightWorld).toBe(sim.world);
    },
  );
});
