// The world with doors in it, and a run that has them.
import type { RoomDoorway } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  type Body,
  type Box,
  type Command,
  createNear,
  createSim,
  doorOf,
  type IWorldQuery,
  lightLevelAt,
  type Point,
  type Sim,
  step,
  type SweepHit,
  vitalsOf,
  type Waypoint,
} from '../src';
import { flipDoor, withDoors } from '../src/doors';
import type { RunningSim } from '../src/sim';
import { FakeWorld } from '../src/testing/fake-world';
import { between, GOBLIN, source, spawn, WARRIOR } from './fixtures';
import { placed } from './combat/fixtures';
import { archer, ARCHERY, arrowsIn, SHOT } from './projectiles/fixtures';
import { block } from './walks';

const at = (x: number, y: number, z: number): Point => ({ x, y, z });
const box = (centre: Point, size: Point): Box => ({ centre, size });

/** A hall 12 by 8 m, cut in two along x = 0 by a wall with a gap from z = -1 to 1. */
const WALLS: Box[] = [
  box(at(0, -0.15, 0), at(12.6, 0.3, 8.6)),
  block(-6.3, -6, -4.3, 4.3),
  block(6, 6.3, -4.3, 4.3),
  block(-6.3, 6.3, -4.3, -4),
  block(-6.3, 6.3, 4, 4.3),
  block(-0.15, 0.15, -4.05, -0.95),
  block(-0.15, 0.15, 0.95, 4.05),
];
const WORLD = new FakeWorld(WALLS);

const doorway = (door: RoomDoorway['door']): RoomDoorway => ({
  centre: at(0, 1.5, 0),
  size: at(0.3, 3, 2),
  between: [0, 1],
  door,
});

/** The hall with a doorway in its gap, and whoever else is asked for. */
function hall(door: RoomDoorway['door'], more: Partial<Parameters<typeof createSim>[0]> = {}): Sim {
  return createSim({
    seed: 1,
    world: WORLD,
    boxes: WALLS,
    lights: [],
    rules: ARCHERY,
    doorways: [doorway(door)],
    ...more,
  });
}

const doorsOf = (sim: Sim) => {
  const { doors } = sim as RunningSim;
  if (!doors) throw new Error('This run has no doors');
  return doors;
};

/** Steps the run, with the commands on every tick. */
function run(sim: Sim, ticks: number, commands: readonly Command[] = []): void {
  for (let tick = 0; tick < ticks; tick += 1) step(sim, commands);
}

describe('a run without doorways', () => {
  it('has the world that it was given', () => {
    const plain: Sim[] = [
      createSim({ seed: 1, world: WORLD, lights: [] }),
      createSim({ seed: 1, world: WORLD, lights: [], areas: [], doorways: [] }),
    ];

    for (const sim of plain) {
      expect(sim.world).toBe(WORLD);
      expect((sim as RunningSim).doors).toBeNull();
      expect(doorOf(sim, 0)).toBeNull();
    }
    expect(hall('none').world).not.toBe(WORLD);
  });
});

describe('a door of a run', () => {
  it('stands as content says, and has stood so since long before the start', () => {
    expect(doorOf(hall('shut'), 0)).toEqual({
      shut: true,
      since: -1000,
      web: false,
      burned: false,
      thing: -1,
    });
    expect(doorOf(hall('open'), 0)).toEqual({
      shut: false,
      since: -1000,
      web: false,
      burned: false,
      thing: -1,
    });
  });

  it('is none for a doorway without one, and for a place where no doorway is', () => {
    expect(doorOf(hall('none'), 0)).toBeNull();
    expect(doorOf(hall('shut'), 1)).toBeNull();
    expect(() => {
      flipDoor(doorsOf(hall('none')), 0, 1);
    }).toThrow('no door');
  });

  it('is written into what it is handed', () => {
    const out = { shut: false, since: 0, web: false, burned: false, thing: -1 };

    expect(doorOf(hall('shut'), 0, out)).toBe(out);
    expect(out).toEqual({ shut: true, since: -1000, web: false, burned: false, thing: -1 });
  });

  it('opens and shuts, and says on which tick', () => {
    const sim = hall('shut');
    const through = () => sim.world.lineOfSight(at(-3, 1.5, 0), at(3, 1.5, 0));

    flipDoor(doorsOf(sim), 0, 7);
    expect(doorOf(sim, 0)).toEqual({ shut: false, since: 7, web: false, burned: false, thing: -1 });
    expect(through()).toBe(true);

    flipDoor(doorsOf(sim), 0, 12);
    expect(doorOf(sim, 0)).toEqual({ shut: true, since: 12, web: false, burned: false, thing: -1 });
    expect(through()).toBe(false);
  });

  it('keeps a copy of its doorway', () => {
    const given = { ...doorway('shut'), centre: { x: 0, y: 1.5, z: 0 } };
    const sim = createSim({ seed: 1, world: WORLD, lights: [], doorways: [given] });
    given.centre.x = 100;

    expect(sim.world.lineOfSight(at(-3, 1.5, 0), at(3, 1.5, 0))).toBe(false);
  });

  it('is not shared by two simulations on one world', () => {
    const doorways = [doorway('shut')];
    const [one, two] = [1, 2].map((seed) =>
      createSim({ seed, world: WORLD, lights: [], doorways }),
    );
    if (!one || !two) throw new Error('No simulations');
    const through = (sim: Sim) => sim.world.lineOfSight(at(-3, 1.5, 0), at(3, 1.5, 0));

    flipDoor(doorsOf(one), 0, 1);

    expect([through(one), through(two)]).toEqual([true, false]);
    expect(doorOf(two, 0)?.shut).toBe(true);
    expect(doorways).toEqual([doorway('shut')]);
  });
});

describe.each<[RoomDoorway['door'], boolean]>([
  ['shut', true],
  ['open', false],
])('a door that is %s at the start', (door, stops) => {
  const what = stops ? 'stops' : 'does not stop';

  it(`${what} a walk`, () => {
    const sim = hall(door, { characters: [spawn(WARRIOR, -3, 0)] });

    run(sim, 180, [{ kind: 'move', character: 0, x: 1, z: 0, pace: 'walk' }]);

    const x = sim.characters[0]?.position.x ?? Number.NaN;
    if (stops) expect(x).toBeCloseTo(-0.15 - WARRIOR.radius - 0.01, 9);
    else expect(x).toBeGreaterThan(3);
  });

  it(`${what} an arrow`, () => {
    const sim = hall(door, {
      characters: [placed({ x: -3, z: 0 }), placed(archer(3))],
    });

    step(sim, [{ kind: 'use', character: 1, skill: SHOT.id }]);
    run(sim, 90);

    const health = vitalsOf(sim, 0).health;
    const [arrow] = arrowsIn(sim);
    // It flew, and ended on its own side of the door or in the Warrior's half.
    expect(arrow?.state).not.toBe('quiver');
    if (stops) {
      expect(health).toBe(WARRIOR.health);
      expect(arrow?.position.x).toBeGreaterThan(0.1);
    } else {
      expect(health).toBeLessThan(WARRIOR.health);
    }
  });

  it(`${what} a line of sight, a ray and the light of a torch`, () => {
    const sim = hall(door, {
      lights: [{ source: source(), position: at(-3, 1.5, 0) }],
    });

    expect(sim.world.lineOfSight(at(-3, 1.5, 0), at(3, 1.5, 0))).toBe(!stops);
    expect(sim.world.ray(at(-3, 1.5, 0), at(3, 1.5, 0))).toBe(stops ? 2.85 / 6 : Infinity);
    expect(lightLevelAt(sim, at(2, 0, 0)) > 0).toBe(!stops);
  });

  it(`${stops ? 'is' : 'is not'} ground on top`, () => {
    // The floor is under the gap, and the top of the door 3 m above it.
    expect(hall(door).world.ground(0, at(0, 3, 0))).toBe(stops ? 3 : 0);
  });
});

describe('a route', () => {
  it('leads through a door that is shut, as if it were not there', () => {
    const characters = [spawn(WARRIOR, -3, 0), spawn(GOBLIN, -3, 2)];
    /** The way aslant from one half to the other, which only the gap joins. */
    const wayIn = (sim: Sim): Waypoint[] => {
      const way: Waypoint[] = [];
      const count =
        (sim as RunningSim).paths?.route(GOBLIN.radius, at(-3, 0, 1.5), at(3, 0, -1.5), way) ?? 0;
      return way.slice(0, count);
    };

    const way = wayIn(hall('shut', { characters }));

    expect(way.at(-1)).toMatchObject({ x: 3, z: -1.5 });
    expect(way).toEqual(wayIn(hall('shut', { characters, doorways: [] })));
  });
});

type World = Pick<IWorldQuery, 'lineOfSight' | 'ray' | 'ground' | 'sweep'>;

/** Coordinates on a grid of 5 cm, so that faces and places often fall together. */
const step5 = (min: number, max: number) =>
  fc.oneof(
    fc.integer({ min: min * 20, max: max * 20 }).map((n) => n / 20),
    between(min, max),
  );
const anyBox: fc.Arbitrary<Box> = fc.record({
  centre: fc.record({ x: step5(-4, 4), y: step5(-1, 3), z: step5(-4, 4) }),
  size: fc.record({ x: step5(1, 3), y: step5(1, 3), z: step5(1, 3) }),
});
const anyDoor = fc.record({ box: anyBox, shut: fc.boolean() });
const anyPlace = fc.record({ x: step5(-5, 5), y: step5(-1, 3), z: step5(-5, 5) });
const anyBody: fc.Arbitrary<Body> = fc.record({
  radius: step5(0, 1),
  height: step5(1, 2),
});
const anyMove = fc.record({ body: anyBody, from: anyPlace, to: anyPlace });

const untouched = (): SweepHit => ({ fraction: 7, normalX: 8, normalZ: 9 });

/** What the two worlds say, side by side. */
function answers(world: World, body: Body, from: Point, to: Point): number[] {
  const hit = untouched();
  const stopped = world.sweep(body, from, to, hit);
  return [
    Number(stopped),
    hit.fraction,
    hit.normalX,
    hit.normalZ,
    Number(world.lineOfSight(from, to)),
    world.ray(from, to),
    world.ground(body.radius, from),
  ];
}

const same = (a: readonly number[], b: readonly number[]): boolean =>
  a.every((value, index) => Object.is(value, b[index]));

function doored(walls: readonly Box[], doors: readonly { box: Box; shut: boolean }[]): World {
  const all = doors.map((door) => door.box);
  const live = doors.map((door) => (door.shut ? door.box : undefined));
  return withDoors(new FakeWorld(walls), createNear(all), live);
}

describe('the world with doors', () => {
  it('answers as a world of the walls and the shut doors would', async () => {
    const seen = { stopped: 0, byADoor: 0, free: 0 };

    await fc.assert(
      fc.property(
        fc.array(anyBox, { maxLength: 8 }),
        fc.array(anyDoor, { minLength: 1, maxLength: 6 }),
        fc.array(anyMove, { minLength: 20, maxLength: 20 }),
        (walls, doors, moves) => {
          const shut = doors.filter((door) => door.shut).map((door) => door.box);
          const world = doored(walls, doors);
          const whole = new FakeWorld([...walls, ...shut]);
          const stone = new FakeWorld(walls);
          const leaves = new FakeWorld(shut);
          for (const { body, from, to } of moves) {
            // Of a body inside a wall and a door at once the depth in the walls is not known.
            if (
              stone.sweep(body, from, from, untouched()) &&
              leaves.sweep(body, from, from, untouched())
            )
              continue;
            const got = answers(world, body, from, to);
            const wanted = answers(whole, body, from, to);
            seen.stopped += got[0] ?? 0;
            seen.free += 1 - (got[0] ?? 0);
            if (!same(got, answers(stone, body, from, to))) seen.byADoor += 1;
            if (!same(got, wanted)) expect({ walls, doors, body, from, to, got }).toEqual(wanted);
          }
        },
      ),
      { seed: 319, numRuns: 3000 },
    );

    // Proof that they were a real mix.
    expect(seen.stopped).toBeGreaterThan(5000);
    expect(seen.free).toBeGreaterThan(5000);
    expect(seen.byADoor).toBeGreaterThan(5000);
  });

  it('gives a body that is inside a wall and a door the way out of the wall', () => {
    const wall = box(at(0.5, 1, 0), at(1, 2, 4));
    const world = doored([wall], [{ box: box(at(0, 1, 0.5), at(4, 2, 1)), shut: true }]);
    const hit = untouched();
    const own = untouched();
    new FakeWorld([wall]).sweep({ radius: 0.25, height: 1 }, at(0.25, 0, 0.25), at(1, 0, 1), own);

    expect(world.sweep({ radius: 0.25, height: 1 }, at(0.25, 0, 0.25), at(1, 0, 1), hit)).toBe(
      true,
    );
    expect(hit).toEqual(own);
    expect(hit.fraction).toBe(0);
  });

  it('gives a body inside a door that pushes against a wall the way out of the door', () => {
    // The body touches the wall, at x = 0.25, and stands inside the door from z = -0.2 on.
    const wall = box(at(0.75, 1, 0), at(1, 2, 4));
    const door = box(at(-0.5, 1, 0.3), at(1.5, 2, 1));
    const hit = untouched();

    expect(
      doored([wall], [{ box: door, shut: true }]).sweep(
        { radius: 0.25, height: 1 },
        at(0, 0, 0),
        at(1, 0, 0),
        hit,
      ),
    ).toBe(true);
    expect(hit).toEqual({ fraction: 0, normalX: 0, normalZ: -1 });
  });

  it.each<[string, 'x' | 'z']>([
    ['the face across x', 'x'],
    ['the face across z', 'z'],
  ])('counts the wall of a wall and a door that stop a move alike: %s', (_what, axis) => {
    const faceX = box(at(1.75, 1, 0), at(1, 2, 4));
    const faceZ = box(at(0, 1, 1.75), at(4, 2, 1));
    const [wall, door] = axis === 'x' ? [faceX, faceZ] : [faceZ, faceX];
    const hit = untouched();

    const stopped = doored([wall], [{ box: door, shut: true }]).sweep(
      { radius: 0.25, height: 1 },
      at(0, 0, 0),
      at(2, 0, 2),
      hit,
    );

    expect(stopped).toBe(true);
    expect(hit).toEqual(
      axis === 'x'
        ? { fraction: 0.5, normalX: -1, normalZ: 0 }
        : { fraction: 0.5, normalX: 0, normalZ: -1 },
    );
  });

  it('leaves the hit as it was when nothing stops a sweep', () => {
    const world = doored(WALLS, [{ box: doorway('shut'), shut: true }]);
    const hit = untouched();

    expect(world.sweep({ radius: 0.3, height: 1 }, at(2, 0, 0), at(3, 0, 0), hit)).toBe(false);
    expect(hit).toEqual(untouched());
  });

  it('changes no answer while its doors are open', async () => {
    await fc.assert(
      fc.property(
        fc.array(anyBox, { maxLength: 8 }),
        fc.array(anyBox, { minLength: 1, maxLength: 6 }),
        fc.array(anyMove, { minLength: 20, maxLength: 20 }),
        (walls, doors, moves) => {
          const world = doored(
            walls,
            doors.map((door) => ({ box: door, shut: false })),
          );
          const stone = new FakeWorld(walls);
          for (const { body, from, to } of moves) {
            const got = answers(world, body, from, to);
            const wanted = answers(stone, body, from, to);
            if (!same(got, wanted)) expect({ walls, doors, body, from, to, got }).toEqual(wanted);
          }
        },
      ),
      { seed: 319, numRuns: 500 },
    );
  });

  it('finds a door that shuts again where it was', () => {
    const doors = [box(at(0, 1, 0), at(1, 2, 1)), box(at(5, 1, 0), at(1, 2, 1))];
    const live: (Box | undefined)[] = [undefined, undefined];
    const world = withDoors(new FakeWorld([]), createNear(doors), live);
    const through = () => world.lineOfSight(at(3, 1, 0), at(8, 1, 0));

    expect(through()).toBe(true);
    live[1] = doors[1];
    expect(through()).toBe(false);
  });
});
