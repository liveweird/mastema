import { type Box, type IWorldQuery, type Point, simOf } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { setupOf } from '../src/duel';
import { createJoltWorld, type JoltWorld, loadJolt } from '../src/world/jolt-world';
import { boxesOf } from '../src/world/pieces';
import { createWorld, type World } from '../src/world/world';

const at = (x: number, y: number, z: number): Point => ({ x, y, z });

const PILLAR: Box = { centre: at(0, 1, 0), size: at(1, 2, 1) };
const FLOOR: Box = { centre: at(0, -0.05, 0), size: at(20, 0.1, 20) };

const ROOM = entry(ROOMS, 'torch-room');
const ROOM_BOXES = boxesOf(ROOM, PIECES, BURNABLES);
/** Where the flame of that room burns. */
const FLAME = ROOM.lights[0]?.position ?? at(0, 0, 0);

const worlds: JoltWorld[] = [];

/** A world that is destroyed after its test, even a failed one: Jolt has room for only a few. */
async function worldOf(boxes: readonly Box[]): Promise<JoltWorld> {
  const world = await createJoltWorld(boxes);
  worlds.push(world);
  return world;
}

afterEach(() => {
  for (const world of worlds.splice(0)) world.destroy();
});

describe('the room in Jolt', () => {
  it('lets the pillar block the line and an open path pass', async () => {
    const world = await worldOf(ROOM_BOXES);

    // On the far side of the pillar from the flame, and on the near side of the room.
    expect(world.lineOfSight(FLAME, at(-3.4, 0.5, -2.6))).toBe(false);
    expect(world.lineOfSight(FLAME, at(3, 0.5, 2))).toBe(true);
  });

  it('lets the flame see the surfaces it lights', async () => {
    const world = await worldOf(ROOM_BOXES);

    // The floor, the far wall, the left wall and the near side of the pillar.
    for (const surface of [at(3, 0, 2), at(2, 1, -5.5), at(-6.5, 1, 2), at(-0.6, 1.5, -0.8)]) {
      expect(world.lineOfSight(FLAME, surface), JSON.stringify(surface)).toBe(true);
    }
  });
});

describe('the boxes of the room', () => {
  it('leave no way under or between them', async () => {
    const world = await worldOf(ROOM_BOXES);
    const fake = new FakeWorld(ROOM_BOXES);

    for (const [from, to] of [
      // At floor level, straight through the pillar and through the far wall.
      [at(-1.2, 0, -3), at(-1.2, 0, 1)],
      [at(3, 0, -5), at(3, 0, -7)],
      // Along the plane where the two walls meet.
      [at(-6.5, 1, -5), at(-6.5, 1, -7)],
    ] as const) {
      expect(world.lineOfSight(from, to), JSON.stringify({ from, to })).toBe(false);
      expect(fake.lineOfSight(from, to), JSON.stringify({ from, to })).toBe(false);
    }
  });
});

describe('a destroyed world', () => {
  it('answers no questions', async () => {
    const world = await createJoltWorld([PILLAR]);
    world.destroy();

    expect(() => world.lineOfSight(FLAME, at(0, 0, 0))).toThrow('destroyed');
  });

  it('can be destroyed again without harm to a newer one', async () => {
    const old = await createJoltWorld([PILLAR]);
    old.destroy();
    const world = await worldOf([PILLAR]);
    old.destroy();

    expect(world.lineOfSight(at(-3, 1, 0), at(3, 1, 0))).toBe(false);
    expect(world.lineOfSight(at(-3, 1, 2), at(3, 1, 2))).toBe(true);
  });
});

// Each line is asked of both worlds, in both directions.
describe.each<[string, Box[], Point, Point, boolean]>([
  ['passes beside a box', [PILLAR], at(-3, 1, 2), at(3, 1, 2), true],
  ['passes over a box', [PILLAR], at(-3, 3, 0), at(3, 3, 0), true],
  ['runs through a box', [PILLAR], at(-3, 1, 0), at(3, 1, 0), false],
  ['runs through a box aslant', [PILLAR], at(-3, 0.5, -3), at(3, 1.5, 3), false],
  ['stops short of a box', [PILLAR], at(-3, 1, 0), at(-1, 1, 0), true],
  ['ends on a face', [PILLAR], at(-3, 1, 0), at(-0.5, 1, 0), true],
  ['leaves a face for the box', [PILLAR], at(-0.5, 1, 0), at(3, 1, 0), false],
  ['runs along a face', [PILLAR], at(-3, 1, 0.5), at(3, 1, 0.5), true],
  ['touches an edge', [PILLAR], at(-1.5, 1, -0.5), at(0.5, 1, 1.5), true],
  ['ends on the floor', [FLOOR], at(0, 2, 0), at(3, 0, 1), true],
  ['runs along the floor', [FLOOR], at(-3, 0, 0), at(3, 0, 0), true],
  ['passes through the floor', [FLOOR], at(0, 2, 0), at(3, -1, 1), false],
  ['starts inside a box', [PILLAR], at(0, 1, 0), at(3, 1, 0), false],
  ['lies inside a box', [PILLAR], at(-0.2, 1, 0), at(0.2, 1, 0), false],
  ['is one point inside a box', [PILLAR], at(0, 1, 0), at(0, 1, 0), false],
  ['is one point on a face', [PILLAR], at(-0.5, 1, 0), at(-0.5, 1, 0), true],
  ['is one point in the open', [PILLAR], at(2, 1, 0), at(2, 1, 0), true],
  ['crosses an empty world', [], at(-3, 1, 0), at(3, 1, 0), true],
])('a line that %s', (_what, boxes, from, to, sight) => {
  it(`is ${sight ? 'clear' : 'blocked'}, as in the fake world`, async () => {
    const world = await worldOf(boxes);
    const fake = new FakeWorld(boxes);

    expect([world.lineOfSight(from, to), world.lineOfSight(to, from)]).toEqual([sight, sight]);
    expect([fake.lineOfSight(from, to), fake.lineOfSight(to, from)]).toEqual([sight, sight]);
  });
});

// Jolt's boxes are 1 mm smaller on every side than the fake world's.
describe('where Jolt and the fake world differ', () => {
  async function answers(boxes: Box[], from: Point, to: Point): Promise<boolean[]> {
    const world = await worldOf(boxes);
    return [world.lineOfSight(from, to), new FakeWorld(boxes).lineOfSight(from, to)];
  }
  /** A line along the pillar, so far below its top, which is at 2 m. */
  const below = (depth: number) => [at(-3, 2 - depth, 0), at(3, 2 - depth, 0)] as const;

  it('sees through the outermost millimetre of a box', async () => {
    expect(await answers([PILLAR], ...below(0.0005))).toEqual([true, false]);
    expect(await answers([PILLAR], ...below(0.002))).toEqual([false, false]);
  });

  it('sees a point less than 1 mm inside a box', async () => {
    const justInside = at(-0.4995, 1, 0);

    expect(await answers([PILLAR], at(-3, 1, 0), justInside)).toEqual([true, false]);
  });

  it('opens a seam 2 mm wide where two boxes touch', async () => {
    const wall: Box[] = [
      { centre: at(-0.5, 1, 0), size: at(1, 2, 1) },
      { centre: at(0.5, 1, 0), size: at(1, 2, 1) },
    ];
    /** A line through the wall, so far from where its two boxes meet. */
    const through = (x: number) => [at(x, 1, -3), at(x, 1, 3)] as const;

    expect(await answers(wall, ...through(0.0005))).toEqual([true, false]);
    expect(await answers(wall, ...through(0.002))).toEqual([false, false]);
  });
});

/** The room's boxes with every face moved outwards by so many metres. */
function moveFaces(by: number): FakeWorld {
  return new FakeWorld(
    ROOM_BOXES.map(({ centre, size }) => ({
      centre,
      size: at(size.x + 2 * by, size.y + 2 * by, size.z + 2 * by),
    })),
  );
}

/** A coordinate, in steps of a millimetre. */
const metres = (min: number, max: number) =>
  fc.integer({ min: min * 1000, max: max * 1000 }).map((mm) => mm / 1000);
/** Anywhere in the room, in its walls or just outside it. */
const nearTheRoom = fc.record({ x: metres(-8, 7), y: metres(-1, 4), z: metres(-7, 6) });

describe('over random lines in the room', () => {
  it('agrees with the fake world', async () => {
    const world = await worldOf(ROOM_BOXES);
    const fake = new FakeWorld(ROOM_BOXES);
    // A line is left out when moving every face by 1 cm would change its answer.
    const grown = moveFaces(0.01);
    const shrunk = moveFaces(-0.01);
    const answers = { clear: 0, blocked: 0 };

    await fc.assert(
      fc.property(nearTheRoom, nearTheRoom, (from, to) => {
        fc.pre(grown.lineOfSight(from, to) === shrunk.lineOfSight(from, to));
        const sight = fake.lineOfSight(from, to);
        answers[sight ? 'clear' : 'blocked'] += 1;
        expect(world.lineOfSight(from, to)).toBe(sight);
      }),
      { numRuns: 10_000 },
    );

    // Proof that the lines were a real mix.
    expect(answers.clear).toBeGreaterThan(1000);
    expect(answers.blocked).toBeGreaterThan(1000);
  });
});

describe('a door in Jolt and in the plain world', () => {
  const room = entry(ROOMS, 'doors');
  const boxes = boxesOf(room, PIECES, BURNABLES);
  const [first, ...others] = room.doorways;
  if (!first) throw new Error('The room doors has no doorway');

  const games: World[] = [];

  /** The game's world of the room, with Jolt in it. Destroyed after its test, as `worldOf`'s are. */
  async function gameWorld(): Promise<World> {
    const world = await createWorld(boxes);
    games.push(world);
    return world;
  }

  afterEach(() => {
    for (const world of games.splice(0)) world.destroy();
  });

  /** The world of a run in the room, over `base`, with its first door as said. */
  const doored = (base: IWorldQuery, door: 'open' | 'shut') =>
    simOf({ ...setupOf(room, 1), doorways: [{ ...first, door }, ...others] }, base).world;

  /** Lines about the first doorway, each with whether the shut door stands in them. */
  const LINES: [string, Point, Point, boolean][] = [
    ['from the Warrior to the brazier', at(1.4, 1.6, -3), at(-4, 1.3, -3), true],
    ['from the goblin to the Warrior', at(-4, 1.05, -1), at(1.4, 1.6, -3), true],
    ['low, through the middle', at(3, 0.1, -3), at(-3, 0.1, -3), true],
    ['aslant, near the end of the doorway', at(1, 1, -4.2), at(-1, 1, -3.2), true],
    ['over the door and the walls', at(3, 3.5, -3), at(-3, 3.5, -3), false],
    ['through the gap without a door', at(3, 1, 4), at(-3, 1, 4), false],
    ['along the near side of the door', at(0.4, 1, -5), at(0.4, 1, -1), false],
  ];

  it.each(LINES)('say the same of a line %s', async (_what, from, to, crosses) => {
    const jolt = await gameWorld();
    for (const door of ['shut', 'open'] as const) {
      const clear = door === 'open' || !crosses;
      for (const world of [doored(jolt, door), doored(new FakeWorld(boxes), door)]) {
        expect([world.lineOfSight(from, to), world.lineOfSight(to, from)], door).toEqual([
          clear,
          clear,
        ]);
      }
    }
  });

  it('say the same of random lines past a shut door and through an open one', async () => {
    const jolt = await gameWorld();
    const fake = new FakeWorld(boxes);
    const grow = (by: number) =>
      new FakeWorld(
        boxes.map(({ centre, size }) => ({
          centre,
          size: at(size.x + 2 * by, size.y + 2 * by, size.z + 2 * by),
        })),
      );
    const [grown, shrunk] = [grow(0.01), grow(-0.01)];
    const near = fc.record({ x: metres(-3, 3), y: metres(0, 3), z: metres(-5, -1) });
    const shut = [doored(jolt, 'shut'), doored(fake, 'shut')] as const;
    const open = [doored(jolt, 'open'), doored(fake, 'open')] as const;
    let held = 0;

    await fc.assert(
      fc.property(near, near, (from, to) => {
        fc.pre(grown.lineOfSight(from, to) === shrunk.lineOfSight(from, to));
        for (const [ofJolt, ofFake] of [shut, open]) {
          expect(ofJolt.lineOfSight(from, to)).toBe(ofFake.lineOfSight(from, to));
        }
        held += Number(open[1].lineOfSight(from, to) !== shut[1].lineOfSight(from, to));
      }),
      { seed: 319, numRuns: 5000 },
    );

    // Proof that the door decided some of them.
    expect(held).toBeGreaterThan(100);
  });
});

describe('the memory of Jolt', () => {
  /** How much of its WebAssembly memory Jolt has free, and how large that memory is. */
  async function memory(): Promise<{ free: number; size: number }> {
    const jolt = await loadJolt();
    return {
      free: jolt.JoltInterface.prototype.sGetFreeMemory(),
      size: jolt.HEAP8.buffer.byteLength,
    };
  }

  function castRays(world: Pick<IWorldQuery, 'lineOfSight'>, count: number): void {
    for (let i = 0; i < count; i++) {
      const x = (i % 101) / 10 - 5;
      const z = (i % 89) / 10 - 4;
      world.lineOfSight(FLAME, at(x, 0.5, z));
    }
  }

  it('shows an object that is not destroyed', async () => {
    const jolt = await loadJolt();
    const before = await memory();

    const leaked = new jolt.Vec3(1, 2, 3);
    expect((await memory()).free).toBeLessThan(before.free);

    jolt.destroy(leaked);
    expect((await memory()).free).toBe(before.free);
  });

  it('does not shrink or grow over 200000 rays', async () => {
    const world = await worldOf(ROOM_BOXES);
    // The first rays may set up what later ones reuse.
    castRays(world, 1000);
    const before = await memory();

    castRays(world, 200_000);

    expect(await memory()).toEqual(before);
  });

  it('comes back when a world is destroyed', async () => {
    const build = async () => {
      const world = await createJoltWorld(ROOM_BOXES);
      castRays(world, 100);
      world.destroy();
    };
    // Jolt registers its types with the first world, once.
    await build();
    const before = await memory();

    for (let i = 0; i < 20; i++) await build();

    expect(await memory()).toEqual(before);
  });
});
