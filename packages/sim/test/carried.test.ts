import type { Character } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  type CharacterSpawn,
  type Command,
  createSim,
  hashSim,
  type IWorldQuery,
  type LightPlacement,
  lightLevelAt,
  type Point,
  type Sim,
  step,
} from '../src';
import { FakeWorld } from '../src/testing/fake-world';
import {
  between,
  CLEAVE,
  flickering,
  GOBLIN,
  open,
  points,
  RULES,
  RUNS,
  seeds,
  source,
  spawn,
  WARRIOR,
} from './fixtures';

/** A torch in the hand of a character. Where it is placed counts for nothing. */
const inHand = (carriedBy: number): LightPlacement => ({
  source: flickering,
  position: { x: 9, y: 9, z: 9 },
  carriedBy,
});

const onTheWall: LightPlacement = { source: flickering, position: { x: 4, y: 2.2, z: 4 } };
const cone: LightPlacement = {
  source: source({ reach: 16, shape: { kind: 'cone', inner: 7, outer: 11 } }),
  position: { x: -3, y: 6.5, z: 0 },
  towards: { x: -3, y: 0, z: 0 },
};

function simOf(
  lights: LightPlacement[],
  characters: CharacterSpawn[],
  world: IWorldQuery = open,
  seed = 1,
): Sim {
  return createSim({ seed, world, lights, rules: RULES, characters });
}

/**
 * Where the light of a character should be: forward along the angle it faces, and left a quarter turn
 * against it, for angles run from +x towards +z, which is clockwise seen from above.
 */
function expected(sim: Sim, id: number, height?: number): Point {
  const character = sim.characters[id];
  if (!character) throw new Error('No such character');
  const { position, facing, stats } = character;
  const angle = Math.atan2(facing.z, facing.x);
  const { forward, left } = stats.carry;
  return {
    x: position.x + forward * Math.cos(angle) + left * Math.cos(angle - Math.PI / 2),
    y: position.y + (height ?? stats.carry.height),
    z: position.z + forward * Math.sin(angle) + left * Math.sin(angle - Math.PI / 2),
  };
}

function expectAt(light: Point | undefined, place: Point): void {
  expect(light?.x).toBeCloseTo(place.x, 9);
  expect(light?.y).toBeCloseTo(place.y, 9);
  expect(light?.z).toBeCloseTo(place.z, 9);
}

/** A character whose carry is shorter on the floor than the radius of its body. */
const carriers: fc.Arbitrary<Character> = fc
  .record({ forward: between(-0.28, 0.28), left: between(-0.28, 0.28), height: between(0, 1.8) })
  .map((carry) => ({ ...WARRIOR, carry }));

/** Commands for each tick: walk some way, at some pace, turned to some point. */
const walks: fc.Arbitrary<Command[][]> = fc
  .array(
    fc.record({
      way: points,
      aim: points,
      pace: fc.constantFrom('sneak' as const, 'walk' as const, 'run' as const),
      ticks: fc.integer({ min: 1, max: 40 }),
    }),
    { minLength: 1, maxLength: 5 },
  )
  .map((legs) =>
    legs.flatMap(({ way, aim, pace, ticks }) => [
      [
        { kind: 'move' as const, character: 0, x: way.x, z: way.z, pace },
        { kind: 'aim' as const, character: 0, x: aim.x, z: aim.z },
      ],
      ...Array.from({ length: ticks - 1 }, () => []),
    ]),
  );

describe('a carried light', () => {
  // Facing +x, its left is towards −z; facing −x, towards +z.
  it.each([
    [0, { x: 0.25, y: 1.5, z: -0.25 }],
    [180, { x: -0.25, y: 1.5, z: 0.25 }],
  ])('is held ahead and to the left of one who faces %i degrees', (facing, place) => {
    const sim = simOf([inHand(0)], [spawn(WARRIOR, 0, 0, facing)]);

    expectAt(sim.lights[0]?.position, place);
    expect(sim.lights[0]?.carriedBy).toBe(0);
  });

  it("is at its carrier's place plus its carry, on every tick", async () => {
    await fc.assert(
      fc.property(seeds, carriers, between(0, 360), walks, (seed, carrier, facing, commands) => {
        const sim = simOf([inHand(0)], [spawn(carrier, 0, 0, facing)], open, seed);
        expectAt(sim.lights[0]?.position, expected(sim, 0));

        for (const tick of commands) {
          step(sim, tick);
          expectAt(sim.lights[0]?.position, expected(sim, 0));
        }
      }),
      RUNS,
    );
  });

  it('is never inside a wall', async () => {
    const boxes = [
      { centre: { x: 2, y: 1.5, z: 0 }, size: { x: 1, y: 3, z: 6 } },
      { centre: { x: -2, y: 1.5, z: 0 }, size: { x: 1, y: 3, z: 6 } },
      { centre: { x: 0, y: 1.5, z: 2 }, size: { x: 5, y: 3, z: 1 } },
      { centre: { x: 0, y: 1.5, z: -2 }, size: { x: 5, y: 3, z: 1 } },
    ];
    const inside = ({ x, y, z }: Point): boolean =>
      boxes.some(
        ({ centre, size }) =>
          Math.abs(x - centre.x) <= size.x / 2 &&
          Math.abs(y - centre.y) <= size.y / 2 &&
          Math.abs(z - centre.z) <= size.z / 2,
      );
    await fc.assert(
      fc.property(carriers, between(0, 360), walks, (carrier, facing, commands) => {
        const sim = simOf([inHand(0)], [spawn(carrier, 0, 0, facing)], new FakeWorld(boxes));
        for (const tick of commands) {
          step(sim, tick);
          const light = sim.lights[0];
          expect(light && inside(light.position)).toBe(false);
        }
      }),
      RUNS,
    );
  });

  // The senses of a tick read the light where its carrier is at the end of that tick's movement.
  it('has moved by the time the senses look', () => {
    const from: number[] = [];
    const world: IWorldQuery = {
      // Only the rays of the carried light start at the height of its carry.
      lineOfSight: (a) => {
        if (a.y === 1.5) from.push(a.x);
        return true;
      },
      sweep: () => false,
      ray: () => Infinity,
      ground: () => -Infinity,
    };
    // The goblin sees the Warrior only as far as the light on him allows: 9 m is beyond the dark.
    const sim = simOf([inHand(0)], [spawn(WARRIOR, 0, 0, 0), spawn(GOBLIN, 9, 0, 180)], world);
    const walk: Command = { kind: 'move', character: 0, x: 1, z: 0, pace: 'walk' };

    for (let tick = 0; tick < 5; tick += 1) {
      from.length = 0;
      step(sim, [walk]);

      expect(from.length).toBeGreaterThan(0);
      expect(new Set(from)).toEqual(new Set([sim.lights[0]?.position.x]));
    }
  });

  it('drops to 0.3 m on the tick its carrier dies, and burns on there', () => {
    const killer: CharacterSpawn = {
      ...spawn(GOBLIN, 1.2, 0, 180),
      skills: [{ ...CLEAVE, damage: 1000 }],
    };
    const world: IWorldQuery = {
      lineOfSight: () => true,
      sweep: () => false,
      ray: () => Infinity,
      ground: () => -Infinity,
    };
    const sim = simOf([inHand(0)], [spawn(WARRIOR, 0, 0, 90), killer], world);
    step(sim, [{ kind: 'use', character: 1, skill: 'cleave' }]);

    while (!sim.characters[0]?.dead && sim.tick < 600) {
      expectAt(sim.lights[0]?.position, expected(sim, 0));
      step(sim);
    }

    expect(sim.characters[0]?.dead).toBe(true);
    for (let tick = 0; tick < 60; tick += 1) {
      expectAt(sim.lights[0]?.position, expected(sim, 0, 0.3));
      expect(sim.lights[0]?.lit).toBe(true);
      expect(sim.lights[0]?.brightness).toBeGreaterThan(0);
      step(sim);
    }
  });

  it('moves though it is out, and gives no light', () => {
    const sim = simOf([{ ...inHand(0), lit: false }], [spawn(WARRIOR, 1, 2)]);

    step(sim, [{ kind: 'move', character: 0, x: 1, z: 0, pace: 'walk' }]);

    expectAt(sim.lights[0]?.position, expected(sim, 0));
    expect(sim.lights[0]?.brightness).toBe(0);
  });

  it('leaves the trace of every other light as it was', async () => {
    const trace = (sim: Sim, commands: Command[][]) =>
      commands.map((tick) => {
        step(sim, tick);
        return sim.lights.slice(1).map(({ brightness, position }) => [brightness, { ...position }]);
      });
    const characters = [spawn(WARRIOR, 0, 0)];
    await fc.assert(
      fc.property(seeds, walks, (seed, commands) => {
        const still = { ...onTheWall, position: { x: 0, y: 2, z: 0 } };

        expect(trace(simOf([inHand(0), onTheWall], characters, open, seed), commands)).toEqual(
          trace(simOf([still, onTheWall], characters, open, seed), commands),
        );
      }),
      RUNS,
    );
  });

  it('gives the same levels from the same seed', async () => {
    const levels = (sim: Sim, commands: Command[][], point: Point) =>
      commands.map((tick) => {
        step(sim, tick);
        return [lightLevelAt(sim, point), hashSim(sim)];
      });
    const characters = [spawn(WARRIOR, 0, 0), spawn(GOBLIN, 6, 0, 180)];
    const lights = [inHand(0), inHand(1), onTheWall, cone];
    await fc.assert(
      fc.property(seeds, walks, points, (seed, commands, point) => {
        expect(levels(simOf(lights, characters, open, seed), commands, point)).toEqual(
          levels(simOf(lights, characters, open, seed), commands, point),
        );
      }),
      RUNS,
    );
  });

  it('is refused by a run that does not have its carrier', () => {
    expect(() => simOf([inHand(1)], [spawn(WARRIOR, 0, 0)])).toThrow('There is no character 1');
  });
});
