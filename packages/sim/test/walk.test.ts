// The properties of movement over random walks. walks.ts gives the orders.
import * as fc from 'fast-check';
import { afterAll, describe, expect, it } from 'vitest';

import { type Command, createSim, hashSim, type Pace, type Sim, step } from '../src';
import { FakeWorld } from '../src/testing/fake-world';
import { between, GOBLIN, open, placements, RULES, RUNS, seeds, spawn, WARRIOR } from './fixtures';
import {
  ARENA,
  block,
  countMeetings,
  distanceTo,
  inTheWay,
  type Meetings,
  noMeetings,
  orders,
  walk,
} from './walks';

const world = new FakeWorld(ARENA.boxes);
const BODIES = [WARRIOR, GOBLIN] as const;

const place = fc.record({ x: between(-4.9, 4.9), z: between(-3.9, 3.9), facing: between(0, 360) });
type Place = typeof place extends fc.Arbitrary<infer T> ? T : never;

/** Whether both stand clear of the boxes and of each other, by more than the 1 cm of movement. */
function clear(places: readonly Place[]): boolean {
  const [a, b] = places;
  if (!a || !b) return false;
  return (
    length(a.x - b.x, a.z - b.z) > WARRIOR.radius + GOBLIN.radius + 0.02 &&
    BODIES.every(({ radius, height }, index) => {
      const { x, z } = places[index] ?? a;
      return inTheWay(ARENA.boxes, height).every(
        (box) => distanceTo(box, { x, y: 0, z }) > radius + 0.02,
      );
    })
  );
}

const spawns = fc.tuple(place, place).filter(clear);
const scenes = fc.record({ seed: seeds, at: spawns, given: orders });

function simOf(seed: number, at: readonly Place[]): Sim {
  return createSim({
    seed,
    world,
    lights: [],
    rules: RULES,
    characters: BODIES.map((body, index) => {
      const { x, z, facing } = at[index] ?? { x: 0, z: 0, facing: 0 };
      return spawn(body, x, z, facing);
    }),
  });
}

function length(x: number, z: number): number {
  return Math.sqrt(x * x + z * z);
}

// Thousands of ticks each: quick alone, and several times slower beside the rest of `make check`.
describe('over random walks', () => {
  const met: Meetings = noMeetings();

  afterAll(() => {
    console.log(`random walks on FakeWorld, ticks per character met: ${JSON.stringify(met)}`);
  });

  it('the same seed and commands give the same hash at every tick', async () => {
    await fc.assert(
      fc.property(scenes, ({ seed, at, given }) => {
        const first = simOf(seed, at);
        const recorded: (readonly Command[])[] = [];
        const hashes: number[] = [];
        walk(first, given, ARENA.spots, ({ commands }) => {
          recorded.push(commands);
          hashes.push(hashSim(first));
        });

        const again = simOf(seed, at);
        const replayed = recorded.map((commands) => {
          step(again, commands);
          return hashSim(again);
        });

        expect(replayed).toEqual(hashes);
      }),
      // A hash on every tick is slow, so fewer walks.
      { ...RUNS, numRuns: 20 },
    );
  });

  it('a body never ends a tick inside a box or another body', async () => {
    await fc.assert(
      fc.property(scenes, ({ seed, at, given }) => {
        const sim = simOf(seed, at);
        // The least room to a box and to the other body, over the whole walk.
        let toBox = Infinity;
        let toBody = Infinity;
        walk(sim, given, ARENA.spots, () => {
          countMeetings(sim, ARENA.boxes, ARENA.pillars, met);
          const [a, b] = sim.characters;
          if (!a || !b) return;
          for (const { position, stats } of sim.characters) {
            for (const box of inTheWay(ARENA.boxes, stats.height)) {
              toBox = Math.min(toBox, distanceTo(box, position) - stats.radius);
            }
          }
          const apart = length(a.position.x - b.position.x, a.position.z - b.position.z);
          toBody = Math.min(toBody, apart - a.stats.radius - b.stats.radius);
        });

        // Each holds itself 1 cm clear.
        expect(toBox).toBeGreaterThan(0.01 - 1e-6);
        expect(toBody).toBeGreaterThan(0.01 - 1e-6);
      }),
      RUNS,
    );

    // Proof that the walks met what they should.
    expect(met.wall).toBeGreaterThan(1000);
    expect(met.insideCorner).toBeGreaterThan(100);
    expect(met.pillarSide).toBeGreaterThan(1000);
    expect(met.pillarCorner).toBeGreaterThan(100);
    expect(met.body).toBeGreaterThan(1000);
  });

  it('nobody moves further in a tick than its pace allows', async () => {
    await fc.assert(
      fc.property(scenes, ({ seed, at, given }) => {
        const sim = simOf(seed, at);
        const wanted: (Pace | null)[] = [null, null];
        let over = -Infinity;
        walk(sim, given, ARENA.spots, ({ before, commands }) => {
          for (const command of commands) {
            if (command.kind !== 'move') continue;
            wanted[command.character] = command.x === 0 && command.z === 0 ? null : command.pace;
          }
          for (const { id, position, stats } of sim.characters) {
            const pace = wanted[id];
            const most = pace ? stats.speed[pace] / 60 : 0;
            const from = before[id] ?? position;
            over = Math.max(over, length(position.x - from.x, position.z - from.z) - most);
          }
        });

        expect(over).toBeLessThanOrEqual(1e-9);
        // On the floor, or on the kerb of 20 cm.
        for (const { position } of sim.characters) expect([0, 0.2]).toContain(position.y);
      }),
      RUNS,
    );
  });

  it('the facing stays a unit vector and never turns faster than the turning speed', async () => {
    let turned = 0;
    await fc.assert(
      fc.property(scenes, ({ seed, at, given }) => {
        const sim = simOf(seed, at);
        let offUnit = 0;
        let over = -Infinity;
        walk(sim, given, ARENA.spots, ({ facings }) => {
          for (const { id, facing, stats } of sim.characters) {
            const last = facings[id] ?? facing;
            offUnit = Math.max(offUnit, Math.abs(length(facing.x, facing.z) - 1));
            const cross = last.x * facing.z - last.z * facing.x;
            const dot = last.x * facing.x + last.z * facing.z;
            const degrees = (Math.abs(Math.atan2(cross, dot)) * 180) / Math.PI;
            over = Math.max(over, degrees - stats.turnSpeed / 60);
            if (degrees > 1) turned += 1;
          }
        });

        expect(offUnit).toBeLessThan(1e-12);
        expect(over).toBeLessThanOrEqual(1e-7);
      }),
      RUNS,
    );
    expect(turned).toBeGreaterThan(1000);
  });

  it('a body can always step away from what it has walked up to', async () => {
    let tried = 0;
    await fc.assert(
      fc.property(scenes, ({ seed, at, given }) => {
        const sim = simOf(seed, at);
        walk(sim, given, ARENA.spots, () => undefined);
        step(
          sim,
          sim.characters.map(({ id }) => stand(id)),
        );
        // Then send each straight away from all that is near it, for one tick.
        for (const { id, position, stats } of sim.characters) {
          let x = 0;
          let z = 0;
          const push = (fromX: number, fromZ: number) => {
            const far = length(position.x - fromX, position.z - fromZ);
            x += (position.x - fromX) / far;
            z += (position.z - fromZ) / far;
          };
          for (const box of inTheWay(ARENA.boxes, stats.height)) {
            if (distanceTo(box, position) - stats.radius > 0.02) continue;
            const { centre, size } = box;
            push(
              Math.min(Math.max(position.x, centre.x - size.x / 2), centre.x + size.x / 2),
              Math.min(Math.max(position.z, centre.z - size.z / 2), centre.z + size.z / 2),
            );
          }
          const other = sim.characters[1 - id];
          if (other) {
            const apart = length(other.position.x - position.x, other.position.z - position.z);
            if (apart - stats.radius - other.stats.radius < 0.02) {
              push(other.position.x, other.position.z);
            }
          }
          // Nothing near, or caught between two that face each other.
          if (length(x, z) < 0.9) continue;
          const from = { ...position };
          step(sim, [{ kind: 'move', character: id, x, z, pace: 'walk' }]);
          step(sim, [stand(id)]);
          tried += 1;
          expect(length(position.x - from.x, position.z - from.z)).toBeGreaterThan(
            stats.speed.walk / 60 / 4,
          );
        }
      }),
      { ...RUNS, numRuns: 300 },
    );
    expect(tried).toBeGreaterThan(50);
  });

  it('nobody is pushed', async () => {
    await fc.assert(
      fc.property(scenes, ({ seed, at, given }) => {
        const sim = simOf(seed, at);
        const other = { ...sim.characters[1]?.position };
        walk(
          sim,
          given.map((order) => ({ ...order, who: 0 })),
          ARENA.spots,
          () => undefined,
        );

        expect(sim.characters[1]?.position).toEqual(other);
      }),
      RUNS,
    );
  });

  it('without commands nobody moves', async () => {
    await fc.assert(
      fc.property(seeds, spawns, fc.integer({ min: 1, max: 300 }), (seed, at, ticks) => {
        const sim = simOf(seed, at);
        const places = () =>
          sim.characters.map(({ position, facing, noise }) => [
            { ...position },
            { ...facing },
            noise,
          ]);
        const before = places();

        for (let tick = 0; tick < ticks; tick += 1) step(sim);

        expect(places()).toEqual(before);
      }),
      RUNS,
    );
  });
});

function stand(character: number): Command {
  return { kind: 'move', character, x: 0, z: 0, pace: 'walk' };
}

/**
 * Each wall by its near face, seen from the body: the way from the body into the wall, and the way
 * along it.
 */
const SIDES = [
  { wall: block(2, 3, -60, 60), into: [1, 0], along: [0, 1] },
  { wall: block(-3, -2, -60, 60), into: [-1, 0], along: [0, 1] },
  { wall: block(-60, 60, 2, 3), into: [0, 1], along: [1, 0] },
  { wall: block(-60, 60, -3, -2), into: [0, -1], along: [1, 0] },
] as const;

it('a body that walks almost along a wall can still step away from it', async () => {
  await fc.assert(
    fc.property(
      fc.constantFrom(...SIDES),
      fc.constantFrom(WARRIOR, GOBLIN),
      // Leaning in by 1e-12 to 1e-3 radians, evenly over the powers of ten.
      between(-12, -3),
      between(-5, 5),
      between(0, 0.5),
      fc.boolean(),
      fc.integer({ min: 60, max: 600 }),
      ({ wall, into, along }, body, power, start, gap, back, ticks) => {
        const lean = 10 ** power;
        const way = back ? -1 : 1;
        const [intoX, intoZ] = into;
        const [alongX, alongZ] = along;
        // The near face is 2 m out. It starts this far short of the 1 cm it keeps.
        const out = 2 - body.radius - 0.01 - gap;
        const sim = createSim({
          seed: 1,
          world: new FakeWorld([wall]),
          lights: [],
          rules: RULES,
          characters: [spawn(body, intoX * out + alongX * start, intoZ * out + alongZ * start)],
        });
        const move = (x: number, z: number): Command => ({
          kind: 'move',
          character: 0,
          x,
          z,
          pace: 'walk',
        });
        const [character] = sim.characters;
        if (!character) throw new Error('No character');
        const depth = () => character.position.x * intoX + character.position.z * intoZ;
        const run = (command: Command, count: number) => {
          step(sim, [command]);
          for (let tick = 1; tick < count; tick += 1) step(sim);
        };

        // Up to the wall, then along it.
        run(move(intoX, intoZ), 20);
        const slant = move(alongX * way + intoX * lean, alongZ * way + intoZ * lean);
        const tick = body.speed.walk / 60;
        run(slant, ticks);
        const went = (character.position.x * alongX + character.position.z * alongZ - start) * way;
        const touching = depth();
        run(move(-intoX, -intoZ), 1);

        // It kept walking all the way along, stayed 1 cm clear and then left at once.
        expect(went).toBeGreaterThan(tick * ticks * 0.99);
        expect(touching).toBeLessThanOrEqual(2 - body.radius - 0.01 + 1e-8);
        expect(touching - depth()).toBeCloseTo(tick, 9);
      },
    ),
    { ...RUNS, numRuns: 500 },
  );
});

it('adding a character leaves every light’s trace as it was', async () => {
  await fc.assert(
    fc.property(
      seeds,
      fc.array(placements, { minLength: 1, maxLength: 3 }),
      fc.integer({ min: 1, max: 4 }),
      (seed, lights, count) => {
        const trace = (sim: Sim) =>
          Array.from({ length: 300 }, () => {
            step(sim);
            return sim.lights.map(({ brightness }) => brightness);
          });
        const without = createSim({ seed, world: open, lights });
        const withThem = createSim({
          seed,
          world: open,
          lights,
          rules: RULES,
          characters: Array.from({ length: count }, (_, index) => spawn(GOBLIN, index, 0)),
        });

        expect(trace(withThem)).toEqual(trace(without));
      },
    ),
    { ...RUNS, numRuns: 30 },
  );
});
