import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createSim, type IWorldQuery, type LightPlacement, lightLevelAt, type Point } from '../src';
import { between, open, points, RUNS, seeds, source } from './fixtures';

const origin = { x: 0, y: 0, z: 0 };

function cross(a: Point, b: Point): Point {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

const lengthOf = ({ x, y, z }: Point): number => Math.hypot(x, y, z);

function unit({ x, y, z }: Point): Point {
  const length = lengthOf({ x, y, z });
  return { x: x / length, y: y / length, z: z / length };
}

/** A cone, where it is, and two directions square to its axis to turn away from it. */
const cones = fc
  .record({
    position: points,
    axis: points,
    side: points,
    inner: between(0, 40),
    band: between(0.5, 40),
    // Up to 1, so that the cap on the level hides nothing.
    brightness: between(0.1, 1),
    reach: between(1, 30),
    /** As a share of the reach. */
    distance: between(0.01, 0.95),
  })
  .filter(({ axis, side }) => lengthOf(axis) > 0.1 && lengthOf(cross(axis, side)) > 0.1)
  .map(({ axis, side, inner, band, ...rest }) => ({
    ...rest,
    axis: unit(axis),
    side: unit(cross(axis, side)),
    inner,
    outer: inner + band,
  }));

type Cone = typeof cones extends fc.Arbitrary<infer T> ? T : never;

/** The point at `degrees` from the axis, at the cone's distance. */
function turned({ position, axis, side, reach, distance }: Cone, degrees: number): Point {
  const radians = (degrees * Math.PI) / 180;
  const along = Math.cos(radians) * reach * distance;
  const across = Math.sin(radians) * reach * distance;
  return {
    x: position.x + axis.x * along + side.x * across,
    y: position.y + axis.y * along + side.y * across,
    z: position.z + axis.z * along + side.z * across,
  };
}

function placed({ position, axis, inner, outer, brightness, reach }: Cone): LightPlacement {
  return {
    source: source({ brightness, reach, shape: { kind: 'cone', inner, outer } }),
    position,
    towards: { x: position.x + axis.x, y: position.y + axis.y, z: position.z + axis.z },
  };
}

/** The light level at a point from this one light, in an empty world. */
function levelOf(light: LightPlacement, point: Point, seed = 1): number {
  return lightLevelAt(createSim({ seed, world: open, lights: [light] }), point);
}

/** The same light giving light on every side. */
function everyWay({ source: cone, position }: LightPlacement): LightPlacement {
  return { source: { ...cone, shape: { kind: 'point' } }, position };
}

const shaft = source({ reach: 16, shape: { kind: 'cone', inner: 7, outer: 11 } });
const down = { source: shaft, position: { x: 0, y: 6.5, z: 0 }, towards: origin };

describe('a cone of light', () => {
  it('adds nothing outside its outer angle, and on its axis what a point light adds', async () => {
    await fc.assert(
      fc.property(seeds, cones, between(0.01, 1), (seed, cone, share) => {
        const light = placed(cone);
        const outside = cone.outer + 0.001 + share * (179.999 - cone.outer);
        const onAxis = turned(cone, 0);

        expect(levelOf(light, turned(cone, outside), seed)).toBe(0);
        expect(levelOf(light, onAxis, seed)).toBeCloseTo(levelOf(everyWay(light), onAxis, seed), 9);
      }),
      RUNS,
    );
  });

  it('adds all of it within its inner angle', async () => {
    await fc.assert(
      fc.property(cones, between(0, 1), (cone, share) => {
        const light = placed(cone);
        const within = turned(cone, cone.inner * share * 0.999);

        expect(levelOf(light, within)).toBeCloseTo(levelOf(everyWay(light), within), 9);
      }),
      RUNS,
    );
  });

  it('never gives more as a point turns away from the axis', async () => {
    await fc.assert(
      fc.property(cones, between(0, 1.3), between(0, 1.3), (cone, a, b) => {
        const light = placed(cone);
        const nearer = turned(cone, Math.min(a, b) * cone.outer);
        const further = turned(cone, Math.max(a, b) * cone.outer);

        // Turning a point moves it by a rounding error nearer to or farther from the light.
        expect(levelOf(light, further)).toBeLessThanOrEqual(levelOf(light, nearer) + 1e-9);
      }),
      RUNS,
    );
  });

  // The engine's curve for a spot light: smoothstep from the cosine of the outer angle to the inner.
  it("follows the engine's curve for a spot light between its two angles", async () => {
    await fc.assert(
      fc.property(cones, between(0, 1), (cone, share) => {
        const degrees = cone.inner + share * (cone.outer - cone.inner);
        const cosine = (angle: number) => Math.cos((angle * Math.PI) / 180);
        const t =
          (cosine(degrees) - cosine(cone.outer)) / (cosine(cone.inner) - cosine(cone.outer));
        const held = Math.min(1, Math.max(0, t));
        const light = placed(cone);
        const point = turned(cone, degrees);

        expect(levelOf(light, point)).toBeCloseTo(
          levelOf(everyWay(light), point) * held * held * (3 - 2 * held),
          7,
        );
      }),
      RUNS,
    );
  });

  it('makes the pool of the shaft on the floor', () => {
    const at = (x: number): number => levelOf(down, { x, y: 0, z: 0 });

    expect(at(0)).toBeCloseTo(0.697, 2);
    // Within 7 degrees: 0.8 m from the middle. Beyond 11 degrees: 1.26 m.
    expect(at(0.79)).toBeGreaterThan(0.65);
    expect(at(1)).toBeGreaterThan(0);
    expect(at(1)).toBeLessThan(0.5);
    expect(at(1.27)).toBe(0);
  });

  it('is whole at the light itself', () => {
    expect(levelOf(down, down.position)).toBe(1);
  });

  it('keeps the direction it was given, and shows it to the picture', () => {
    const towards = { x: 3, y: 2.5, z: 0 };
    const sim = createSim({ seed: 1, world: open, lights: [{ ...down, towards }] });

    towards.x = 9;

    expect(sim.lights[0]?.cone?.axis).toEqual({ x: 0.6, y: -0.8, z: 0 });
    expect(
      createSim({ seed: 1, world: open, lights: [everyWay(down)] }).lights[0]?.cone,
    ).toBeNull();
  });

  it.each<[string, Partial<LightPlacement>]>([
    ['nowhere to point', { towards: null }],
    ['only itself to point at', { towards: down.position }],
    ['someone to carry it', { carriedBy: 0 }],
    [
      'an inner angle that is not under the outer',
      { source: source({ shape: { kind: 'cone', inner: 11, outer: 11 } }) },
    ],
  ])('is refused with %s', (_what, change) => {
    expect(() => createSim({ seed: 1, world: open, lights: [{ ...down, ...change }] })).toThrow(
      'cone',
    );
  });
});

describe('the rays of the light level', () => {
  /** A world with nothing in it that counts the lines of sight asked of it. */
  function counting(): IWorldQuery & { rays: number } {
    const world = {
      rays: 0,
      lineOfSight: () => {
        world.rays += 1;
        return true;
      },
      sweep: () => false,
      ray: () => Infinity,
      ground: () => -Infinity,
    };
    return world;
  }

  const raysFor = (lights: LightPlacement[], point: Point): number => {
    const world = counting();
    lightLevelAt(createSim({ seed: 1, world, lights }), point);
    return world.rays;
  };

  it('are asked only for a light that would add something', () => {
    expect(raysFor([down], origin)).toBe(1);
    // Within reach and outside the cone.
    expect(raysFor([down], { x: 3, y: 0, z: 0 })).toBe(0);
    // Out of reach.
    expect(raysFor([everyWay(down)], { x: 30, y: 0, z: 0 })).toBe(0);
    expect(raysFor([{ ...down, lit: false }], origin)).toBe(0);
  });

  it('are not asked once the point is fully lit', () => {
    const bright = { source: source({ brightness: 2 }), position: origin };

    expect(raysFor([bright, bright, bright], origin)).toBe(1);
  });
});
