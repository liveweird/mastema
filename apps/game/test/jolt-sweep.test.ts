import {
  type Body,
  type Box,
  type IWorldQuery,
  type Point,
  STEP,
  type SweepHit,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as fc from 'fast-check';
import { afterEach, describe, expect, it } from 'vitest';

import { createJoltWorld, type JoltWorld, loadJolt } from '../src/world/jolt-world';

const at = (x: number, y: number, z: number): Point => ({ x, y, z });
/** A box by its ends along each axis. */
const box = (min: Point, max: Point): Box => ({
  centre: at((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2),
  size: at(max.x - min.x, max.y - min.y, max.z - min.z),
});
/** A block 1 m square about the origin, from one height to another. */
const block = (bottom: number, top: number) => box(at(-0.5, bottom, -0.5), at(0.5, top, 0.5));

const PILLAR = block(0, 2);
const FLOOR = box(at(-10, -0.3, -10), at(10, 0, 10));
const WARRIOR: Body = { radius: 0.4, height: 1.8 };
const GOBLIN: Body = { radius: 0.3, height: 1.2 };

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

/** What the sweep says, or `null` for a clear way. */
function sweep(
  world: IWorldQuery,
  from: Point,
  to: Point,
  body = WARRIOR,
): (SweepHit & { travel: number }) | null {
  const hit = { fraction: -1, normalX: 0, normalZ: 0 };
  if (!world.sweep(body, from, to, hit)) return null;
  const x = to.x - from.x;
  const z = to.z - from.z;
  return { ...hit, travel: hit.fraction * Math.sqrt(x * x + z * z) };
}

/** The angle between two answers' normals, in degrees. */
function between(a: SweepHit, b: SweepHit): number {
  const cosine = a.normalX * b.normalX + a.normalZ * b.normalZ;
  return (Math.acos(Math.min(1, cosine)) * 180) / Math.PI;
}

type Expected = null | { travel: number; normal: readonly [number, number] };

/** Within 5 mm of travel and 3 degrees. */
function expectAnswer(hit: ReturnType<typeof sweep>, expected: Expected): void {
  if (expected === null) {
    expect(hit).toBeNull();
    return;
  }
  if (!hit) throw new Error('Nothing stopped the body');
  const [normalX, normalZ] = expected.normal;
  expect(Math.abs(hit.travel - expected.travel)).toBeLessThan(0.005);
  expect(between(hit, { fraction: 0, normalX, normalZ })).toBeLessThan(3);
  expect(Math.hypot(hit.normalX, hit.normalZ)).toBeCloseTo(1, 6);
}

/** Where the body meets the pillar's corner when it moves along z = 0.8. */
const SHORT = Math.sqrt(0.07);
const FACE: Expected = { travel: 2.1, normal: [-1, 0] };

describe.each<[string, Box[], Point, Point, Expected]>([
  ['stops at a face', [PILLAR], at(-3, 0, 0), at(1, 0, 0), FACE],
  ['stops at the far face', [PILLAR], at(3, 0, 0), at(-1, 0, 0), { travel: 2.1, normal: [1, 0] }],
  ['stops at a side', [PILLAR], at(0, 0, 3), at(0, 0, -1), { travel: 2.1, normal: [0, 1] }],
  ['passes beside', [PILLAR], at(-3, 0, 0.95), at(3, 0, 0.95), null],
  [
    'meets a corner',
    [PILLAR],
    at(-3, 0, 0.8),
    at(3, 0, 0.8),
    { travel: 2.5 - SHORT, normal: [-SHORT / 0.4, 0.75] },
  ],
  ['passes over a box lower than the step', [block(0, 0.25)], at(-3, 0, 0), at(3, 0, 0), null],
  ['passes over a box as high as the step', [block(0, STEP)], at(-3, 0, 0), at(3, 0, 0), null],
  ['walks on the floor', [FLOOR], at(-3, 0, 0), at(3, 0, 0), null],
  ['is stopped by a parapet 1 m high', [block(0, 1)], at(-3, 0, 0), at(3, 0, 0), FACE],
  [
    'is stopped by a beam below the top of its head',
    [block(1.7, 3)],
    at(-3, 0, 0),
    at(3, 0, 0),
    FACE,
  ],
  ['passes under a beam above its head', [block(1.9, 3)], at(-3, 0, 0), at(3, 0, 0), null],
  ['walks level above a parapet', [block(0, 1)], at(-3, 1, 0), at(3, 0, 0), null],
  ['is moved level', [block(0, 1)], at(-3, 0, 0), at(3, 5, 0), FACE],
  ['starts in touch and moves away', [PILLAR], at(-0.9, 0, 0), at(-3, 0, 0), null],
  ['starts in touch and slides along', [PILLAR], at(-0.9, 0, -3), at(-0.9, 0, 3), null],
  ['starts in touch and slides past', [PILLAR], at(-0.9, 0, 0), at(-0.9, 0, 3), null],
  ['starts in touch and stands', [PILLAR], at(-0.9, 0, 0), at(-0.9, 0, 0), null],
  [
    'starts in touch and pushes on',
    [PILLAR],
    at(-0.9, 0, 0),
    at(1, 0, 0),
    { travel: 0, normal: [-1, 0] },
  ],
  [
    'starts inside and moves deeper',
    [PILLAR],
    at(-0.6, 0, 0),
    at(1, 0, 0),
    { travel: 0, normal: [-1, 0] },
  ],
  [
    'starts inside and moves out',
    [PILLAR],
    at(-0.6, 0, 0),
    at(-3, 0, 0),
    { travel: 0, normal: [-1, 0] },
  ],
  [
    'starts under a face and stands',
    [PILLAR],
    at(0.2, 0, 0.05),
    at(0.2, 0, 0.05),
    { travel: 0, normal: [1, 0] },
  ],
  [
    'starts inside beside a corner',
    [PILLAR],
    at(0.7, 0, 0.7),
    at(3, 0, 3),
    { travel: 0, normal: [Math.SQRT1_2, Math.SQRT1_2] },
  ],
  // The shortest way out of this box is up, which a level move cannot take.
  [
    'starts inside a box just above the step',
    [block(0, 0.45)],
    at(0.2, 0, 0),
    at(2, 0, 0),
    { travel: 0, normal: [1, 0] },
  ],
  [
    'starts inside beside a corner of such a box',
    [block(0, 0.45)],
    at(0.6, 0, 0.6),
    at(0.6, 0, 0.6),
    { travel: 0, normal: [Math.SQRT1_2, Math.SQRT1_2] },
  ],
  [
    'starts in the very middle of such a box',
    [block(0, 0.45)],
    at(0, 0, 0),
    at(0, 0, 0),
    { travel: 0, normal: [-1, 0] },
  ],
  ['stands in the open', [PILLAR], at(3, 0, 0), at(3, 0, 0), null],
  ['moves in an empty world', [], at(-3, 0, 0), at(3, 0, 0), null],
])('a body that %s', (_what, boxes, from, to, expected) => {
  it('gets the same answer from both worlds', async () => {
    expectAnswer(sweep(new FakeWorld(boxes), from, to), expected);
    expectAnswer(sweep(await worldOf(boxes), from, to), expected);
  });
});

// Jolt's boxes are 1 mm smaller on every side, and the rim of its cylinder is rounded by 5 cm.
describe('where Jolt and the fake world differ on a sweep', () => {
  async function both(boxes: Box[], from: Point, to: Point) {
    return [sweep(await worldOf(boxes), from, to), sweep(new FakeWorld(boxes), from, to)] as const;
  }

  it('lets a body leave from 0.5 mm inside a face', async () => {
    const [jolt, fake] = await both([PILLAR], at(-0.8995, 0, 0), at(-3, 0, 0));

    expect(jolt).toBeNull();
    expect(fake?.fraction).toBe(0);
  });

  it('stops a body 0.8 mm nearer the true face', async () => {
    const [jolt, fake] = await both([PILLAR], at(-3, 0, 0), at(1, 0, 0));

    expect((jolt?.travel ?? 0) - (fake?.travel ?? 0)).toBeCloseTo(0.0008, 4);
  });

  it('passes over a box less than 1 mm higher than the step', async () => {
    const [jolt, fake] = await both([block(0, STEP + 0.0005)], at(-3, 0, 0), at(3, 0, 0));

    expect(jolt).toBeNull();
    expect(fake?.travel).toBeCloseTo(2.1, 9);
  });

  it('lets the rounded rim go up to 5 cm into a box just above the step', async () => {
    const [jolt, fake] = await both([block(0, STEP + 0.01)], at(-3, 0, 0), at(3, 0, 0));
    const further = (jolt?.travel ?? 0) - (fake?.travel ?? 0);

    expect(further).toBeGreaterThan(0.01);
    expect(further).toBeLessThan(0.05);
    expect(jolt?.normalX).toBeCloseTo(-1, 3);
  });
});

describe('a sweep that Jolt answers', () => {
  it('leaves the hit as it was when the way is clear', async () => {
    const world = await worldOf([PILLAR]);
    const hit = { fraction: 7, normalX: 8, normalZ: 9 };

    expect(world.sweep(WARRIOR, at(-3, 0, 2), at(3, 0, 2), hit)).toBe(false);
    expect(hit).toEqual({ fraction: 7, normalX: 8, normalZ: 9 });
  });

  it('is as true 500 m from the origin', async () => {
    const far = (x: number, z: number) => at(x + 500, 0, z + 500);
    const world = await worldOf([box(at(499.5, 0, 499.5), at(500.5, 2, 500.5))]);

    expectAnswer(sweep(world, far(-3, 0), far(1, 0)), FACE);
    expectAnswer(sweep(world, far(-3, 0.8), far(3, 0.8)), {
      travel: 2.5 - SHORT,
      normal: [-SHORT / 0.4, 0.75],
    });
  });
});

describe('a destroyed world', () => {
  it('sweeps no more', async () => {
    const world = await createJoltWorld([PILLAR]);
    world.destroy();

    expect(() => sweep(world, at(-3, 0, 0), at(3, 0, 0))).toThrow('destroyed');
  });
});

/** A coordinate, in steps of a millimetre. */
const metres = (min: number, max: number) =>
  fc.integer({ min: min * 1000, max: max * 1000 }).map((mm) => mm / 1000);
const spot = fc.record({ x: metres(-7, 7), y: fc.constant(0), z: metres(-7, 7) });
const bodies = fc.constantFrom(WARRIOR, GOBLIN);

/** A pillar and a long thin wall, well apart. */
const APART = [PILLAR, box(at(-6, 0, 4), at(6, 3, 4.5))];
/** Jolt's distance from a point on the floor to a box, and the way from the box to the point. */
function away(point: Point, { centre, size }: Box) {
  const x = point.x - centre.x;
  const z = point.z - centre.z;
  const outX = Math.sign(x) * Math.max(Math.abs(x) - size.x / 2 + 0.001, 0);
  const outZ = Math.sign(z) * Math.max(Math.abs(z) - size.z / 2 + 0.001, 0);
  return { distance: Math.hypot(outX, outZ), x: outX, z: outZ };
}

describe('a body where Jolt stopped it', () => {
  it('can slide along the box and leave it', async () => {
    const world = await worldOf(APART);

    await fc.assert(
      fc.property(bodies, spot, spot, (body, from, to) => {
        fc.pre(APART.every((each) => away(from, each).distance > body.radius + 0.01));
        const hit = sweep(world, from, to, body);
        fc.pre(hit !== null);
        const rest = at(
          from.x + (to.x - from.x) * hit.fraction,
          0,
          from.z + (to.z - from.z) * hit.fraction,
        );
        const near = APART.map((each) => away(rest, each)).reduce((a, b) =>
          a.distance < b.distance ? a : b,
        );
        const normalX = near.x / near.distance;
        const normalZ = near.z / near.distance;
        // A tick's walk.
        const move = (x: number, z: number) => at(rest.x + x * 0.05, 0, rest.z + z * 0.05);

        expect(sweep(world, rest, move(-normalZ, normalX), body)).toBeNull();
        expect(sweep(world, rest, move(normalZ, -normalX), body)).toBeNull();
        expect(sweep(world, rest, move(normalX, normalZ), body)).toBeNull();
        expect(sweep(world, rest, move(-normalX, -normalZ), body)).not.toBeNull();
      }),
      { seed: 319, numRuns: 5000 },
    );
  });

  it('loses at most 1 cm of a move that only grazes a corner', async () => {
    const world = await worldOf([PILLAR]);
    // Jolt's corner, 0.499 m out, is 40 micrometres inside the body's path: almost side on.
    const side = 0.39996;
    const meets = 3 - 0.499 - Math.sqrt(0.4 * 0.4 - side * side);
    const hit = sweep(world, at(-3, 0, 0.499 + side), at(3, 0, 0.499 + side));

    // At this angle Jolt places the contact itself only to about 1 mm.
    expect(hit?.travel).toBeGreaterThan(meets - 0.012);
    expect(hit?.travel).toBeLessThan(meets - 0.008);
  });
});

/** Walls, pillars, a parapet, a kerb and a step over a floor, some of them crossing. */
const SCENE: Box[] = [
  FLOOR,
  box(at(-6, 0, -6), at(-5, 3, 6)),
  box(at(-6, 0, -6), at(6, 3, -5)),
  box(at(5, 0, -5), at(5.2, 1, 6)),
  box(at(0.4, 0, -2.1), at(1.6, 3, -0.9)),
  box(at(-2.6, 0, 2.4), at(-1.4, 3, 3.6)),
  box(at(2, 0, 2), at(4, 0.45, 3)),
  box(at(-3, 0, -3), at(-2, 0.2, -1)),
];

/**
 * Whether 1 cm more or less of radius would change the answer: whether something stops the body, or
 * which thing does, as when one radius grazes a corner and the other goes on to a wall.
 */
function onAKnifeEdge(world: FakeWorld, { radius, height }: Body, from: Point, to: Point): boolean {
  const wide = sweep(world, from, to, { radius: radius + 0.01, height });
  const narrow = sweep(world, from, to, { radius: radius - 0.01, height });
  if (!wide || !narrow) return wide !== narrow;
  return Math.abs(wide.travel - narrow.travel) > 0.1;
}

describe('over random sweeps in a scene', () => {
  it('agrees with the fake world', async () => {
    const world = await worldOf(SCENE);
    const fake = new FakeWorld(SCENE);
    const answers = { clear: 0, stopped: 0, inside: 0 };

    await fc.assert(
      fc.property(bodies, spot, spot, (body, from, to) => {
        fc.pre(!onAKnifeEdge(fake, body, from, to));
        const expected = sweep(fake, from, to, body);
        const hit = sweep(world, from, to, body);
        answers[!expected ? 'clear' : expected.fraction > 0 ? 'stopped' : 'inside'] += 1;

        expectAnswer(
          hit,
          expected && { travel: expected.travel, normal: [expected.normalX, expected.normalZ] },
        );
      }),
      { seed: 319, numRuns: 10_000 },
    );

    // Proof that the sweeps were a real mix.
    expect(answers.clear).toBeGreaterThan(1000);
    expect(answers.stopped).toBeGreaterThan(1000);
    expect(answers.inside).toBeGreaterThan(500);
  });
});

/** Sweeps across the scene, of the whole room and of one tick's walk, from a fixed pattern. */
function moves(count: number, length: number): [Point, Point][] {
  return Array.from({ length: count }, (_, i) => {
    const from = at((i % 101) / 8 - 6, 0, (i % 89) / 7 - 6);
    const way = at(((i % 13) - 6) / 6, 0, ((i % 17) - 8) / 8);
    return [from, at(from.x + way.x * length, 0, from.z + way.z * length)];
  });
}

describe('the memory of Jolt under sweeps', () => {
  /** How much of its WebAssembly memory Jolt has free, and how large that memory is. */
  async function memory(): Promise<{ free: number; size: number }> {
    const jolt = await loadJolt();
    return {
      free: jolt.JoltInterface.prototype.sGetFreeMemory(),
      size: jolt.HEAP8.buffer.byteLength,
    };
  }

  /** Each sweep gets a new body object, of one of two sizes. */
  function sweepMany(world: IWorldQuery, count: number): void {
    const hit = { fraction: 0, normalX: 0, normalZ: 0 };
    for (const [i, [from, to]] of moves(count, 4).entries()) {
      world.sweep({ ...(i % 2 ? WARRIOR : GOBLIN) }, from, to, hit);
    }
  }

  it('does not shrink or grow over 200000 sweeps', async () => {
    const world = await worldOf(SCENE);
    // The first sweeps make the shapes and whatever Jolt sets up once.
    sweepMany(world, 2000);
    const before = await memory();

    sweepMany(world, 200_000);

    expect(await memory()).toEqual(before);
  });

  it('keeps one shape for each size of body', async () => {
    const world = await worldOf(SCENE);
    sweep(world, at(0, 0, 0), at(1, 0, 0), WARRIOR);
    const one = await memory();

    for (const body of [GOBLIN, { radius: 0.4, height: 1.2 }]) {
      const before = await memory();
      sweep(world, at(0, 0, 0), at(1, 0, 0), body);
      expect((await memory()).free).toBeLessThan(before.free);
    }
    const all = await memory();
    sweep(world, at(0, 0, 0), at(1, 0, 0), { ...WARRIOR });

    expect(await memory()).toEqual(all);
    expect(all.free).toBeLessThan(one.free);
  });

  it('comes back when a world that has swept is destroyed', async () => {
    const build = async () => {
      const world = await createJoltWorld(SCENE);
      sweepMany(world, 100);
      world.destroy();
    };
    // Jolt registers its types with the first world, once.
    await build();
    const before = await memory();

    for (let i = 0; i < 20; i++) await build();

    expect(await memory()).toEqual(before);
  });

  it('says what a sweep costs', async () => {
    const world = await worldOf(SCENE);
    const fake = new FakeWorld(SCENE);
    const hit = { fraction: 0, normalX: 0, normalZ: 0 };
    const microseconds = (swept: IWorldQuery, lines: [Point, Point][]) => {
      const start = performance.now();
      for (const [from, to] of lines) swept.sweep(WARRIOR, from, to, hit);
      return (((performance.now() - start) * 1000) / lines.length).toFixed(2);
    };

    for (const [name, length] of [
      ['a 5 cm step', 0.05],
      ['a move of up to 6 m', 4],
    ] as const) {
      const lines = moves(100_000, length);
      // Once unmeasured, to warm up.
      microseconds(world, lines);
      microseconds(fake, lines);
      // Recorded in docs/adr/0004, from this line in the log.
      console.log(
        `per sweep, ${name}: Jolt ${microseconds(world, lines)} µs, ` +
          `FakeWorld ${microseconds(fake, lines)} µs`,
      );
    }
  });
});
