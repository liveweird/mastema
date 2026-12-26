// The way of a sound in a place with doorways: straight within an area, from one area to another
// through the doorways, and never shorter than the straight way (docs/design/senses.md).
import type { RoomArea, RoomDoorway } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createSim, type Point, soundDistance } from '../src';
import { createDoors, flipDoor } from '../src/doors';
import type { RunningSim } from '../src/sim';
import { createSound, type Sound } from '../src/sound';
import { between, open, RULES, RUNS } from './fixtures';

const MUFFLES = 10;

const area = (from: number, to: number): RoomArea => ({
  centre: { x: (from + to) / 2, y: 3.5, z: 0 },
  size: { x: to - from, y: 9, z: 12 },
});

/** A doorway in a wall across x, its floor at `y`. */
const doorway = (
  x: number,
  z: number,
  one: number,
  other: number,
  door: RoomDoorway['door'] = 'open',
  y = 0,
): RoomDoorway => ({
  centre: { x, y: y + 1.35, z },
  size: { x: 0.3, y: 3.3, z: 2 },
  between: [one, other],
  door,
});

// Three areas in a row along x, and one more that no doorway leads to.
const AREAS = [area(-10, 0), area(0, 10), area(10, 20), area(20, 30)];
/** Two doorways between the first two areas, and one on to the third. */
const DOORWAYS = [doorway(0, -3, 0, 1), doorway(0, 4, 0, 1), doorway(10, 0, 1, 2)];
/** One doorway after the other. */
const CHAIN = [doorway(0, -3, 0, 1), doorway(10, 0, 1, 2)];

const at = (x: number, z: number, y = 0): Point => ({ x, y, z });

/** The distance on the floor. */
const flat = (a: Point, b: Point): number =>
  Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z));
const straight = (a: Point, b: Point): number =>
  Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);

/** The sound of the doorways with these doors shut. */
function soundOf(
  doorways: readonly RoomDoorway[] = DOORWAYS,
  shut: readonly number[] = [],
  areas: readonly RoomArea[] = AREAS,
): Sound {
  const sound = createSound(areas, doorways, MUFFLES);
  sound.work(doorways.map((_doorway, place) => (shut.includes(place) ? 1 : 0)));
  return sound;
}

const FIRST = at(-3, -1);
const SECOND = at(4, -1);
const THIRD = at(14, 2);

describe('the way of a sound', () => {
  it('goes the straight way in one area, to the last bit', () => {
    const sound = soundOf(DOORWAYS, [0, 1, 2]);
    const from = at(1.1, -5.3, 0.7);
    const to = at(9.7, 3.9, 2.3);

    expect(sound.way(from, to)).toBe(soundDistance(open, from, to));
  });

  it('takes a place without doorways for one room', () => {
    const walled = createSim({ seed: 1, world: open, lights: [], rules: RULES, areas: AREAS });

    expect(walled.world).toBe(open);
    expect(walled.world.sound).toBeUndefined();
    expect(soundDistance(walled.world, FIRST, THIRD)).toBe(straight(FIRST, THIRD));
  });

  it('goes from one area to the next through the doorway', () => {
    const sound = soundOf([doorway(0, -3, 0, 1)]);
    const mouth = at(0, -3);

    expect(sound.way(FIRST, SECOND)).toBeCloseTo(flat(FIRST, mouth) + flat(mouth, SECOND), 12);
    expect(sound.way(FIRST, SECOND)).toBeGreaterThan(straight(FIRST, SECOND) + 0.5);
  });

  it('goes on from doorway to doorway', () => {
    const sound = soundOf(CHAIN);
    const [one, two] = [at(0, -3), at(10, 0)];

    expect(sound.way(FIRST, THIRD)).toBeCloseTo(
      flat(FIRST, one) + flat(one, two) + flat(two, THIRD),
      12,
    );
  });

  // The first and the last share no area: the way between them is a chain of steps.
  it('goes through area after area, with a muffle for each shut door on the way', () => {
    const doorways = [...CHAIN, doorway(20, 3, 2, 3)];
    const [one, two, three] = [at(0, -3), at(10, 0), at(20, 3)];
    const last = at(27, -2);
    const way = flat(FIRST, one) + flat(one, two) + flat(two, three) + flat(three, last);

    expect(soundOf(doorways).way(FIRST, last)).toBeCloseTo(way, 12);
    expect(soundOf(doorways, [0, 1, 2]).way(FIRST, last)).toBeCloseTo(way + 3 * MUFFLES, 12);
    expect(soundOf(doorways, [1]).way(last, FIRST)).toBeCloseTo(way + MUFFLES, 12);
  });

  // The doorway stands from -0.3 to 3 m. An end above or below it goes on from its edge.
  it.each([
    [2, 2],
    [5, 3],
    [-1, -0.3],
  ])('takes an end %s m high to the doorway at %s m', (height, held) => {
    const sound = soundOf([doorway(0, -3, 0, 1)]);
    const high = at(-3, -1, height);
    const mouth = at(0, -3, held);
    // Far enough aside that the way round is longer than the straight one.
    const aside = at(4, 3);

    expect(sound.way(high, aside)).toBeCloseTo(straight(high, mouth) + flat(mouth, aside), 12);
  });

  it('never goes a shorter way than the straight one', async () => {
    const height = between(-1, 7);
    const point = fc.record({ x: between(-10, 10), y: height, z: between(-6, 6) });
    // A doorway may stand anywhere: nothing here rests on where content puts one.
    const gap = fc.record({
      x: between(-10, 10),
      y: height,
      z: between(-6, 6),
      shut: fc.boolean(),
    });
    const met = { round: 0, straight: 0 };
    await fc.assert(
      fc.property(fc.array(gap, { minLength: 1, maxLength: 6 }), point, point, (gaps, from, to) => {
        const doorways = gaps.map((g) => doorway(g.x, g.z, 0, 1, 'open', g.y));
        const shut = gaps.flatMap((g, place) => (g.shut ? [place] : []));
        const way = soundOf(doorways, shut).way(from, to);
        const least = soundDistance(open, from, to);

        if (way > least) met.round += 1;
        else met.straight += 1;
        if (way < least) expect(way).toBeGreaterThanOrEqual(least);
      }),
      RUNS,
    );
    expect(met.round).toBeGreaterThan(10);
    expect(met.straight).toBeGreaterThan(10);
  });

  it('is as long one way as the other, to the last bit', async () => {
    const point = fc.record({ x: between(-10, 20), y: between(0, 3), z: between(-6, 6) });
    const gap = fc.record({ z: between(-5, 5), y: between(0, 2), shut: fc.boolean() });
    let through = 0;
    await fc.assert(
      fc.property(fc.array(gap, { minLength: 4, maxLength: 4 }), point, point, (gaps, from, to) => {
        const doorways = gaps.map((g, place) =>
          // Two between the first two areas, and two on to the third.
          doorway(place < 2 ? 0 : 10, g.z, place < 2 ? 0 : 1, place < 2 ? 1 : 2, 'open', g.y),
        );
        const shut = gaps.flatMap((g, place) => (g.shut ? [place] : []));
        const sound = soundOf(doorways, shut);
        const there = sound.way(from, to);
        const back = sound.way(to, from);

        if (there !== soundDistance(open, from, to)) through += 1;
        if (there !== back) expect(there).toBe(back);
      }),
      RUNS,
    );
    expect(through).toBeGreaterThan(50);
  });

  it('is longer by what the rules say for each shut door on it, and by nothing for an open one', () => {
    const opened = soundOf(CHAIN).way(FIRST, THIRD);

    expect(soundOf(CHAIN, [0]).way(FIRST, THIRD)).toBeCloseTo(opened + MUFFLES, 12);
    expect(soundOf(CHAIN, [1]).way(FIRST, THIRD)).toBeCloseTo(opened + MUFFLES, 12);
    expect(soundOf(CHAIN, [0, 1]).way(FIRST, THIRD)).toBeCloseTo(opened + 2 * MUFFLES, 12);
  });

  it('goes round by the open doorway when a door is shut and that is shorter', () => {
    const [near, far] = [at(0, -3), at(0, 4)];
    const through = flat(FIRST, near) + flat(near, SECOND);
    const round = flat(FIRST, far) + flat(far, SECOND);
    expect(round).toBeGreaterThan(through);
    expect(round).toBeLessThan(through + MUFFLES);

    expect(soundOf().way(FIRST, SECOND)).toBeCloseTo(through, 12);
    expect(soundOf(DOORWAYS, [0]).way(FIRST, SECOND)).toBeCloseTo(round, 12);
    // With both shut, the shorter of the two is muffled once.
    expect(soundOf(DOORWAYS, [0, 1]).way(FIRST, SECOND)).toBeCloseTo(through + MUFFLES, 12);
  });

  it('is not heard where no doorway leads', () => {
    const lonely = at(25, 0);

    expect(soundOf().way(FIRST, lonely)).toBe(Infinity);
    expect(soundOf().way(lonely, FIRST)).toBe(Infinity);
    expect(soundOf([]).way(FIRST, SECOND)).toBe(Infinity);
  });

  it.each([
    ['beyond every area', at(40, 0)],
    ['over them all', at(5, 0, 20)],
    ['under them all', at(5, 0, -5)],
  ])('goes straight to and from a point %s', (_where, outside) => {
    const sound = soundOf(DOORWAYS, [0, 1, 2]);

    expect(sound.way(FIRST, outside)).toBe(straight(FIRST, outside));
    expect(sound.way(outside, FIRST)).toBe(straight(outside, FIRST));
  });

  it('counts a point on a border for the area that comes first', () => {
    const sound = soundOf(DOORWAYS, [0, 1, 2]);
    const border = at(0, 0);

    expect(sound.way(border, FIRST)).toBe(straight(border, FIRST));
    expect(sound.way(border, SECOND)).toBeGreaterThan(straight(border, SECOND) + MUFFLES);
    // The other way about, the second area comes first.
    const swapped = soundOf([doorway(0, -3, 0, 1)], [0], [area(0, 10), area(-10, 0)]);
    expect(swapped.way(border, SECOND)).toBe(straight(border, SECOND));
    expect(swapped.way(border, FIRST)).toBeGreaterThan(straight(border, FIRST) + MUFFLES);
  });
});

describe('the table of ways', () => {
  const POINTS = [FIRST, SECOND, THIRD, at(-9, 5), at(9, -5), at(19, -6), at(0.2, 0)];
  const ways = (sound: Sound): number[] =>
    POINTS.flatMap((from) => POINTS.map((to) => sound.way(from, to)));

  it('is worked out at the start for the doors that are shut then', () => {
    const doors = createDoors([doorway(0, -3, 0, 1, 'shut'), doorway(10, 0, 1, 2)], AREAS, MUFFLES);
    if (!doors) throw new Error('There are doorways');

    expect(ways(doors.sound)).toEqual(ways(soundOf(CHAIN, [0])));
  });

  it('after a door has changed is the table built anew', () => {
    const doors = createDoors(DOORWAYS, AREAS, MUFFLES);
    if (!doors) throw new Error('There are doorways');

    for (const [door, shut] of [
      [0, [0]],
      [2, [0, 2]],
      [1, [0, 1, 2]],
      [0, [1, 2]],
    ] as const) {
      flipDoor(doors, door, 60);

      expect(ways(doors.sound), `with ${shut.join()} shut`).toEqual(ways(soundOf(DOORWAYS, shut)));
    }
  });

  it('keeps its own copy of the areas', () => {
    const areas = AREAS.map(({ centre, size }) => ({ centre: { ...centre }, size: { ...size } }));
    const doors = createDoors(CHAIN, areas, MUFFLES);
    if (!doors) throw new Error('There are doorways');
    const before = ways(doors.sound);

    for (const { centre } of areas) centre.x += 100;

    expect(ways(doors.sound)).toEqual(before);
  });

  it('is what the world of a run with doorways tells of', () => {
    const sim = createSim({
      seed: 1,
      world: open,
      lights: [],
      rules: RULES,
      areas: AREAS,
      doorways: CHAIN,
    }) as RunningSim;
    if (!sim.doors) throw new Error('There are doorways');

    expect(soundDistance(sim.world, FIRST, THIRD)).toBe(soundOf(CHAIN).way(FIRST, THIRD));
    flipDoor(sim.doors, 1, 1);
    expect(soundDistance(sim.world, FIRST, THIRD)).toBe(soundOf(CHAIN, [1]).way(FIRST, THIRD));
  });
});
