// What is seen: the line from the eyes to the middle of the other body, the cone, and the light.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type IWorldQuery, lightLevelAt, sightRange, type Sim } from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import { between, GOBLIN, open, RUNS, source, spawn, WARRIOR } from '../fixtures';
import { block } from '../walks';
import { inside, known, levelUnder, lightOver, put, sceneOf, sense, sighted } from './scenes';

const SPOT = fc.record({ x: between(-7, 7), z: between(-7, 7), facing: between(0, 360) });
type Spot = typeof SPOT extends fc.Arbitrary<infer T> ? T : never;

const LAMPS = fc.array(
  fc.record({ x: between(-10, 10), z: between(-10, 10), brightness: between(0, 3) }),
  { maxLength: 3 },
);

const PILLARS = [block(-4, -2.5, -1, 0.5), block(2, 3.5, -4, -2.5), block(0, 1.5, 3, 4.5)];

function placed(sim: Sim, [a, b]: readonly [Spot, Spot]): void {
  put(sim, 0, a.x, a.z, a.facing);
  put(sim, 1, b.x, b.z, b.facing);
}

/** What the rules say, worked out with the tools a test may use. */
function shouldSee(sim: Sim, world: IWorldQuery, observer: number, other: number): boolean {
  const from = inside(sim).characters[observer];
  const to = inside(sim).characters[other];
  if (!from || !to) throw new Error('No such character');
  const x = to.position.x - from.position.x;
  const z = to.position.z - from.position.z;
  const far = Math.hypot(x, z);
  const off = Math.abs(
    Math.atan2(from.facing.x * z - from.facing.z * x, from.facing.x * x + from.facing.z * z),
  );
  const eyes = { ...from.position, y: from.stats.eyeHeight };
  const middle = { ...to.position, y: to.stats.height / 2 };
  const { cone, lit, dark, around } = from.stats.sight;
  const range = dark + (lit - dark) * lightLevelAt(sim, middle);
  return (
    world.lineOfSight(eyes, middle) &&
    (far <= around || ((off * 180) / Math.PI <= cone / 2 && far <= range))
  );
}

describe('sight', () => {
  it('is what the rules say, for any two in a room with pillars and lamps', async () => {
    const world = new FakeWorld(PILLARS);
    const seen = { ticks: 0, seen: 0, blocked: 0, outsideCone: 0, byLight: 0, inDark: 0, near: 0 };

    await fc.assert(
      fc.property(LAMPS, fc.tuple(SPOT, SPOT), (lamps, at) => {
        const lights = lamps.map(({ x, z, brightness }) => lightOver(x, z, 1.5, brightness));
        const sim = sceneOf({ world, lights });
        placed(sim, at);
        sense(sim);

        for (const [observer, other] of [
          [0, 1],
          [1, 0],
        ] as const) {
          const expected = shouldSee(sim, world, observer, other);
          expect(known(sim, observer, other).seen).toBe(expected);

          const [from, to] = [inside(sim).characters[observer], inside(sim).characters[other]];
          if (!from || !to) continue;
          const far = Math.hypot(to.position.x - from.position.x, to.position.z - from.position.z);
          seen.ticks += 1;
          if (expected) seen.seen += 1;
          if (expected && far <= from.stats.sight.around) seen.near += 1;
          if (expected && far > from.stats.sight.dark) seen.byLight += 1;
          if (!expected && far <= from.stats.sight.dark) seen.inDark += 1;
          const eyes = { ...from.position, y: from.stats.eyeHeight };
          const middle = { ...to.position, y: to.stats.height / 2 };
          if (!world.lineOfSight(eyes, middle)) seen.blocked += 1;
          const along = (to.position.x - from.position.x) * from.facing.x;
          if (along + (to.position.z - from.position.z) * from.facing.z < 0) seen.outsideCone += 1;
        }
      }),
      { ...RUNS, numRuns: 1000 },
    );

    console.log(`sight over random scenes, looks: ${JSON.stringify(seen)}`);
    expect(seen.seen).toBeGreaterThan(200);
    expect(seen.ticks - seen.seen).toBeGreaterThan(200);
    expect(seen.blocked).toBeGreaterThan(50);
    expect(seen.outsideCone).toBeGreaterThan(200);
    expect(seen.byLight).toBeGreaterThan(20);
    expect(seen.inDark).toBeGreaterThan(50);
    expect(seen.near).toBeGreaterThan(10);
  });

  it('never passes a block', async () => {
    await fc.assert(
      fc.property(
        between(0.1, 3),
        between(0.01, 6),
        between(0.01, 6),
        between(-3, 3),
        between(-3, 3),
        between(0, 360),
        between(0, 360),
        between(0, 3),
        (thick, before, after, z1, z2, facing1, facing2, brightness) => {
          // A wall across the whole floor, far enough from where the two are first put, with one
          // of them on each side of it.
          const world = new FakeWorld([block(10, 10 + thick, -100, 100)]);
          const sim = sceneOf({
            world,
            lights: [
              lightOver(9.5, z1, 1.8, brightness),
              lightOver(10.5 + thick, z2, 1.2, brightness),
            ],
          });
          put(sim, 0, 10 - before, z1, facing1);
          put(sim, 1, 10 + thick + after, z2, facing2);
          sense(sim);

          expect(known(sim, 0, 1).seen).toBe(false);
          expect(known(sim, 1, 0).seen).toBe(false);
        },
      ),
      RUNS,
    );
  });

  it('looks from the eyes to the middle of the body', () => {
    // A wall 1.1 m high: the Warrior's eyes, at 1.6 m, look over it to a goblin whose middle is at
    // 0.6 m only from near the wall. The goblin's, at 1.05 m, never do.
    const world = new FakeWorld([block(2, 2.2, -5, 5, 1.1)]);
    const sim = sceneOf({ world, lights: [lightOver(3, 0, 1.2)] });
    put(sim, 0, 1.6, 0, 0);
    put(sim, 1, 6, 0, 180);
    sense(sim);

    expect(known(sim, 0, 1).seen).toBe(true);
    expect(known(sim, 1, 0).seen).toBe(false);
  });

  it('sees nobody outside the cone and beyond 2 m, however bright', async () => {
    let outside = 0;
    await fc.assert(
      fc.property(between(0, 360), between(0, 360), between(2.001, 14), (facing, way, far) => {
        const off = Math.abs(((way - facing + 540) % 360) - 180);
        fc.pre(off > GOBLIN.sight.cone / 2 + 1e-6);
        outside += 1;
        const x = far * Math.cos((way * Math.PI) / 180);
        const z = far * Math.sin((way * Math.PI) / 180);
        // The goblin looks from the origin, and a bright lamp hangs over the Warrior.
        const sim = sceneOf({ lights: [lightOver(x, z, 1.8, 3)] });
        put(sim, 1, 0, 0, facing);
        put(sim, 0, x, z);
        sense(sim);

        expect(known(sim, 1, 0).seen).toBe(false);
      }),
      { ...RUNS, numRuns: 500 },
    );
    expect(outside).toBeGreaterThan(200);
  });

  it.each<[string, number, number, number, boolean]>([
    ['just inside the edge of the cone', 54.9, 4, 1, true],
    ['on the edge of the cone', 55, 4, 1, true],
    ['just outside the edge of the cone', 55.1, 4, 1, false],
    ['behind, 2 m off', 180, 2, 0, true],
    ['behind, further than 2 m', 180, 2.001, 3, false],
    ['ahead in the dark, at the dark range', 0, 6, 0, true],
    ['ahead in the dark, beyond it', 0, 6.001, 0, false],
    ['ahead in full light, at the lit range', 0, 14, 3, true],
    ['ahead in full light, beyond it', 0, 14.001, 3, false],
  ])('sees one %s: %s degrees, %s m', (_where, degrees, far, brightness, expected) => {
    const x = far * Math.cos((degrees * Math.PI) / 180);
    const z = far * Math.sin((degrees * Math.PI) / 180);
    const lights = brightness === 0 ? [] : [lightOver(x, z, 1.8, brightness)];
    const sim = sceneOf({
      lights,
      characters: [spawn(GOBLIN, 0, 0, 0), spawn(WARRIOR, 20, 0, 180)],
    });
    put(sim, 1, x, z);
    sense(sim);

    expect(known(sim, 0, 1).seen).toBe(expected);
  });

  it('reaches from the dark range to the lit range, never less for more light', async () => {
    await fc.assert(
      fc.property(
        between(0, 50),
        between(0, 50),
        between(0, 1),
        between(0, 1),
        (dark, more, a, b) => {
          const sight = { ...GOBLIN.sight, cone: 110, around: 2, dark, lit: dark + more };

          expect(sightRange(sight, 0)).toBe(dark);
          expect(sightRange(sight, 1)).toBeCloseTo(dark + more, 12);
          expect(sightRange(sight, Math.max(a, b))).toBeGreaterThanOrEqual(
            sightRange(sight, Math.min(a, b)),
          );
        },
      ),
      RUNS,
    );
  });

  it('sees a body exactly as far as the light on it allows', async () => {
    const seen = { yes: 0, no: 0 };
    await fc.assert(
      fc.property(between(0, 1.5), between(0, 1.5), between(2, 16), (a, b, far) => {
        const look = (brightness: number) => {
          const sim = sceneOf({
            lights: [lightOver(far, 0, 1.8, brightness)],
            characters: [spawn(GOBLIN, 0, 0, 0), spawn(WARRIOR, 20, 0, 180)],
          });
          put(sim, 1, far, 0);
          sense(sim);
          return known(sim, 0, 1).seen;
        };
        const dimmer = look(Math.min(a, b));
        const brighter = look(Math.max(a, b));
        const range = 6 + 8 * levelUnder(a);
        fc.pre(Math.abs(far - range) > 1e-9);

        expect(look(a)).toBe(far <= range);
        expect(Number(brighter)).toBeGreaterThanOrEqual(Number(dimmer));
        seen[look(a) ? 'yes' : 'no'] += 1;
      }),
      RUNS,
    );
    expect(seen.yes).toBeGreaterThan(20);
    expect(seen.no).toBeGreaterThan(20);
  });

  // The way x runs from the goblin's eyes, and it faces that way at 0 degrees.
  it.each<[string, number, number, 'sneak' | 'walk', boolean]>([
    ['one who walks behind it, from 2 m', 180, 2, 'walk', true],
    ['nobody who sneaks behind it further off than 1 m', 180, 1.01, 'sneak', false],
    ['one who sneaks behind it within 1 m', 180, 0.99, 'sneak', true],
    ['one who sneaks at its side only within 1 m', 90, 1.01, 'sneak', false],
    ['one who sneaks before its eyes, as ever', 0, 5.9, 'sneak', true],
  ])('notices %s', (_whom, degrees, far, pace, expected) => {
    const sim = sceneOf({ characters: [spawn(GOBLIN, 0, 0, degrees), spawn(WARRIOR, 30, 0)] });
    put(sim, 1, far, 0);
    // He stands: it is the pace that he holds that counts.
    const him = inside(sim).characters[1];
    if (him) him.intent.pace = pace;
    sense(sim);

    expect(known(sim, 0, 1).seen).toBe(expected);
  });

  it.each<[string, number, number, number]>([
    ['further than it ever sees', 0, 15, 0],
    ['outside the cone and beyond 2 m', 180, 8, 0],
    ['within the dark range', 0, 5, 1],
    ['outside the cone and within 2 m', 180, 1.5, 1],
    ['where only light can tell', 0, 8, 2],
  ])('casts no ray it can do without: %s', (_where, degrees, far, rays) => {
    let cast = 0;
    const world: IWorldQuery = {
      sweep: open.sweep,
      ray: open.ray,
      ground: open.ground,
      lineOfSight: () => {
        cast += 1;
        return true;
      },
    };
    const sim = sceneOf({
      world,
      // One lamp, which reaches the body wherever it is in this table.
      lights: [{ source: source({ reach: 100 }), position: { x: 0, y: 2, z: 0 } }],
      characters: [
        spawn(GOBLIN, 0, 0, degrees),
        spawn(sighted({ lit: 0, dark: 0, around: 0 }), 30, 0),
      ],
    });
    put(sim, 1, far, 0);
    sense(sim);

    expect(cast).toBe(rays);
  });
});
