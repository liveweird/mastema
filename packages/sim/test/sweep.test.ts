import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type Body, type Box, createSweep, type Point, STEP, type SweepHit } from '../src';

const at = (x: number, y: number, z: number): Point => ({ x, y, z });
/** A box by its ends along each axis. */
const box = (min: Point, max: Point): Box => ({
  centre: at((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2),
  size: at(max.x - min.x, max.y - min.y, max.z - min.z),
});

const PILLAR = box(at(-0.5, 0, -0.5), at(0.5, 2, 0.5));
const BODY: Body = { radius: 0.4, height: 1.8 };

/** What the sweep says, or `null` for a clear way. */
function sweep(boxes: readonly Box[], from: Point, to: Point, body = BODY): SweepHit | null {
  const hit = { fraction: -1, normalX: 0, normalZ: 0 };
  return createSweep(boxes)(body, from, to, hit) ? hit : null;
}

/** The distance on the floor from a point to a box's footprint: 0 inside it. */
function outside(x: number, z: number, { centre, size }: Box): number {
  const dx = Math.max(Math.abs(x - centre.x) - size.x / 2, 0);
  const dz = Math.max(Math.abs(z - centre.z) - size.z / 2, 0);
  return Math.sqrt(dx * dx + dz * dz);
}

/** Whether a body standing at `from` has the box level with it, so that it could meet it. */
function level({ height }: Body, from: Point, { centre, size }: Box): boolean {
  return centre.y - size.y / 2 < from.y + height && centre.y + size.y / 2 > from.y + STEP;
}

describe('a swept body', () => {
  it('stops where it reaches a face, and says which way the face looks', () => {
    // The pillar's faces are 0.5 m out, and the body reaches 0.4 m from its middle.
    for (const [fromX, fromZ, normalX, normalZ] of [
      [-3, 0, -1, 0],
      [3, 0, 1, 0],
      [0, -3, 0, -1],
      [0, 3, 0, 1],
    ] as const) {
      const hit = sweep([PILLAR], at(fromX, 0, fromZ), at(0, 0, 0));

      expect(hit?.fraction).toBeCloseTo(2.1 / 3, 12);
      expect([hit?.normalX, hit?.normalZ]).toEqual([normalX + 0, normalZ + 0]);
    }
  });

  it('meets a corner where its circle does', () => {
    // 0.3 m off the corner sideways, so 0.4 m from it when still sqrt(0.16 - 0.09) short.
    const hit = sweep([PILLAR], at(-3, 0, 0.8), at(3, 0, 0.8));
    const short = Math.sqrt(0.07);

    expect((hit?.fraction ?? 0) * 6).toBeCloseTo(2.5 - short, 12);
    expect(hit?.normalX).toBeCloseTo(-short / 0.4, 12);
    expect(hit?.normalZ).toBeCloseTo(0.75, 12);
  });

  it('stops at the first of two boxes, however they are listed', () => {
    const near = box(at(1, 0, -1), at(2, 2, 1));
    const far = box(at(4, 0, -1), at(5, 2, 1));

    for (const boxes of [
      [near, far],
      [far, near],
    ]) {
      expect(sweep(boxes, at(-1, 0, 0), at(7, 0, 0))?.fraction).toBeCloseTo(1.6 / 8, 12);
    }
  });

  it('leaves the hit as it was when the way is clear', () => {
    const hit = { fraction: 7, normalX: 8, normalZ: 9 };

    expect(createSweep([PILLAR])(BODY, at(-3, 0, 2), at(3, 0, 2), hit)).toBe(false);
    expect(hit).toEqual({ fraction: 7, normalX: 8, normalZ: 9 });
  });

  it.each<[string, Point, Point]>([
    ['moves away', at(-0.9, 0, 0), at(-3, 0, 0)],
    ['slides along a face', at(-0.9, 0, -3), at(-0.9, 0, 3)],
    ['slides past a corner', at(-0.9, 0, 0), at(-0.9, 0, 2)],
    ['stands still', at(-0.9, 0, 0), at(-0.9, 0, 0)],
    ['stops just short', at(-3, 0, 0), at(-0.9, 0, 0)],
  ])('lets a body that touches a box and %s go', (_what, from, to) => {
    expect(sweep([PILLAR], from, to)).toBeNull();
  });

  it('holds a touching body that pushes into the box', () => {
    expect(sweep([PILLAR], at(-0.9, 0, 0), at(3, 0, 1))).toEqual({
      fraction: 0,
      normalX: -1,
      normalZ: 0,
    });
  });

  it.each<[string, Point, number, number]>([
    ['overlaps the left face', at(-0.6, 0, 0), -1, 0],
    ['is under the face on the right', at(0.3, 0, 0.1), 1, 0],
    ['is under the near face', at(0.1, 0, 0.3), 0, 1],
    ['is under the far face', at(0.1, 0, -0.3), 0, -1],
    ['overlaps a corner', at(0.7, 0, 0.7), Math.SQRT1_2, Math.SQRT1_2],
  ])('gives a body that %s the shortest way out', (_what, from, normalX, normalZ) => {
    // Even a move that leads out, or no move at all.
    for (const to of [from, at(from.x + 3 * normalX, 0, from.z + 3 * normalZ)]) {
      const hit = sweep([PILLAR], from, to);

      expect(hit?.fraction).toBe(0);
      expect(hit?.normalX).toBeCloseTo(normalX, 12);
      expect(hit?.normalZ).toBeCloseTo(normalZ, 12);
    }
  });

  it('gives a body inside two boxes the way out of the one it is deeper in', () => {
    const left = box(at(-2, 0, -1), at(-0.3, 2, 1));
    const right = box(at(0.2, 0, -1), at(2, 2, 1));

    for (const boxes of [
      [left, right],
      [right, left],
    ]) {
      expect(sweep(boxes, at(0, 0, 0), at(0, 0, 0))?.normalX).toBe(-1);
    }
  });

  it.each<[string, number, number, boolean]>([
    ['is lower than the step', 0, 0.25, false],
    ['is as high as the step', 0, STEP, false],
    ['is higher than the step', 0, 0.31, true],
    ['is a parapet 1 m high', 0, 1, true],
    ['starts above the head', BODY.height + 0.01, 3, false],
    ['starts below the top of the head', BODY.height - 0.01, 3, true],
  ])('meets a box that %s only if it should', (_what, bottom, top, stops) => {
    const low = box(at(-0.5, bottom, -0.5), at(0.5, top, 0.5));

    expect(sweep([low], at(-3, 0, 0), at(3, 0, 0)) !== null).toBe(stops);
  });

  it('goes by the height of the start, not of the end', () => {
    const parapet = box(at(-0.5, 0, -0.5), at(0.5, 1, 0.5));

    expect(sweep([parapet], at(-3, 1, 0), at(3, 0, 0))).toBeNull();
    expect(sweep([parapet], at(-3, 0, 0), at(3, 5, 0))).not.toBeNull();
  });
});

/** A coordinate, in steps of a millimetre. */
const metres = (min: number, max: number) =>
  fc.integer({ min: Math.round(min * 1000), max: Math.round(max * 1000) }).map((mm) => mm / 1000);
const spot = fc.record({ x: metres(-5, 5), y: fc.constant(0), z: metres(-5, 5) });
const blocks = fc.array(
  fc
    .record({
      x: metres(-3, 3),
      z: metres(-3, 3),
      width: metres(0.1, 3),
      depth: metres(0.1, 3),
      top: fc.constantFrom(0.2, 1, 3),
    })
    .map(({ x, z, width, depth, top }) => box(at(x, 0, z), at(x + width, top, z + depth))),
  { minLength: 1, maxLength: 4 },
);
const bodies = fc.record({ radius: metres(0.1, 0.8), height: metres(0.5, 2) });
const moves = fc.record({ boxes: blocks, body: bodies, from: spot, to: spot });
const PROPERTY = { seed: 319, numRuns: 2000 };

/** How far the body at a point along the move is from the nearest box it could meet. */
function room(
  { boxes, body, from, to }: { boxes: Box[]; body: Body; from: Point; to: Point },
  share: number,
): number {
  const x = from.x + (to.x - from.x) * share;
  const z = from.z + (to.z - from.z) * share;
  const near = boxes.filter((each) => level(body, from, each));
  return Math.min(Infinity, ...near.map((each) => outside(x, z, each) - body.radius));
}

describe('over random moves', { timeout: 60_000 }, () => {
  it('a swept body never ends inside a box', async () => {
    await fc.assert(
      fc.property(moves, (move) => {
        fc.pre(room(move, 0) >= 0);
        const hit = sweep(move.boxes, move.from, move.to, move.body);
        const end = hit?.fraction ?? 1;

        for (let step = 0; step <= 100; step++) {
          expect(room(move, (end * step) / 100)).toBeGreaterThan(-1e-8);
        }
        // What stopped it is really there.
        if (hit) expect(room(move, hit.fraction)).toBeLessThan(1e-8);
      }),
      PROPERTY,
    );
  });

  it('a longer move in the same direction stops at the same place', async () => {
    await fc.assert(
      fc.property(moves, fc.integer({ min: 2, max: 5 }), ({ boxes, body, from, to }, times) => {
        const dx = to.x - from.x;
        const dz = to.z - from.z;
        const length = Math.sqrt(dx * dx + dz * dz);
        const far = at(from.x + dx * times, 0, from.z + dz * times);
        const short = sweep(boxes, from, to, body);
        const long = sweep(boxes, from, far, body);

        if (short) {
          expect(long).not.toBeNull();
          expect((long?.fraction ?? 0) * times * length).toBeCloseTo(short.fraction * length, 6);
          expect(long?.normalX).toBeCloseTo(short.normalX, 6);
          expect(long?.normalZ).toBeCloseTo(short.normalZ, 6);
        } else if (long) {
          expect(long.fraction * times).toBeGreaterThan(1 - 1e-6);
        }
      }),
      PROPERTY,
    );
  });

  it('a clear move is clear in reverse', async () => {
    await fc.assert(
      fc.property(moves, ({ boxes, body, from, to }) => {
        fc.pre(sweep(boxes, from, to, body) === null);

        expect(sweep(boxes, to, from, body)).toBeNull();
      }),
      PROPERTY,
    );
  });

  it('a body where a sweep left it can slide along the box and leave it', async () => {
    await fc.assert(
      fc.property(bodies, spot, spot, (body, from, to) => {
        const boxes = [PILLAR];
        fc.pre(outside(from.x, from.z, PILLAR) > body.radius);
        const hit = sweep(boxes, from, to, body);
        fc.pre(hit !== null);
        const { fraction, normalX, normalZ } = hit;
        const rest = at(
          from.x + (to.x - from.x) * fraction,
          0,
          from.z + (to.z - from.z) * fraction,
        );
        const move = (x: number, z: number) => at(rest.x + x, 0, rest.z + z);

        expect(sweep(boxes, rest, move(-normalZ, normalX), body)).toBeNull();
        expect(sweep(boxes, rest, move(normalZ, -normalX), body)).toBeNull();
        expect(sweep(boxes, rest, move(normalX, normalZ), body)).toBeNull();
        expect(sweep(boxes, rest, move(-normalX, -normalZ), body)?.fraction).toBeCloseTo(0, 6);
      }),
      PROPERTY,
    );
  });

  // Jolt failed this: a body that leaned into a wall by a hair ended up frozen to it (ADR 0004).
  it('a body that walks almost along a wall can still step away', async () => {
    const wall = box(at(-1, 0, -50), at(0, 3, 50));
    const lean = fc
      .tuple(fc.integer({ min: 1, max: 9999 }), fc.integer({ min: -15, max: -6 }))
      .map(([digits, power]) => digits * 10 ** power);
    let pressed = 0;
    await fc.assert(
      fc.property(
        bodies,
        lean,
        fc.integer({ min: 0, max: 1000 }),
        ({ radius, height }, into, gap) => {
          const body = { radius, height };
          const walk = createSweep([wall]);
          const hit = { fraction: 1, normalX: 0, normalZ: 0 };
          // Up to a micrometre from the wall.
          let here = at(radius + gap * 1e-9, 0, -20);
          for (let tick = 0; tick < 200; tick++) {
            const to = at(here.x - 0.05 * into, 0, here.z + 0.05);
            const stopped = walk(body, here, to, hit);
            const share = stopped ? hit.fraction : 1;
            // What is left of the move goes along the wall.
            here = at(here.x + (to.x - here.x) * share, 0, here.z + 0.05);
            if (stopped) pressed += 1;
            expect(walk(body, here, at(here.x + 0.05, 0, here.z), hit)).toBe(false);
            expect(walk(body, here, at(here.x, 0, here.z + 0.05), hit)).toBe(false);
          }
        },
      ),
      { ...PROPERTY, numRuns: 500 },
    );
    expect(pressed).toBeGreaterThan(10_000);
  });

  it('a body is not stuck a hair deeper than a move may take it', () => {
    const wall = box(at(-1, 0, -50), at(0, 3, 50));
    const here = at(BODY.radius - 1.001e-9, 0, 0);

    expect(sweep([wall], here, at(here.x + 1, 0, 0))).toBeNull();
    expect(sweep([wall], here, at(here.x, 0, 1))).toBeNull();
    expect(sweep([wall], here, at(here.x - 1, 0, 0))?.fraction).toBe(0);
  });
});
