// The rules themselves, where one is more than a line: what of content breaks them is asked by
// content-invariants.test.ts, tests/templates.test.ts and the proof of the dungeons.
import type { Room, RoomBox, RoomDoorway } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { entry, ROOMS } from '../src/content';
import { DOORWAY_RULES, loosePairs, loosePairsAcross } from './room-rules';

/** A box from one corner to the other. */
const box = (
  [x0, x1]: readonly [number, number],
  [y0, y1]: readonly [number, number],
  [z0, z1]: readonly [number, number],
): RoomBox => ({
  stone: 'none',
  centre: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
  size: { x: x1 - x0, y: y1 - y0, z: z1 - z0 },
});

/** The two modules that end at a corner of a template: they touch along one upright edge. */
const along = box([0.95, 3.05], [-0.3, 2.65], [-0.05, 0.95]);
const across = box([-0.05, 0.95], [-0.3, 2.65], [0.95, 3.05]);

describe('boxes that meet loosely', () => {
  it('are named where nothing covers their contact', () => {
    expect(loosePairs([along, across])).toEqual(['0 and 1']);
  });

  it('pass where a third box holds the whole of their contact', () => {
    const corner = box([-0.05, 1.05], [-0.3, 2.65], [-0.05, 1.05]);

    expect(loosePairs([along, across, corner])).toEqual([]);
    expect(loosePairs([corner, along, across])).toEqual([]);
  });

  it('fail where the third box covers their contact only in part', () => {
    const low = box([-0.05, 1.05], [-0.3, 1], [-0.05, 1.05]);

    expect(loosePairs([along, across, low])).toEqual(['0 and 1']);
  });

  it('fail where the third box only touches their contact', () => {
    // Its face lies on the edge that the two share, and so it reaches nowhere past it.
    const beside = box([-0.05, 0.95], [-0.3, 2.65], [-0.05, 0.95]);

    expect(loosePairs([along, across, beside])).toContain('0 and 1');
  });

  it('fail where the third box reaches less than 5 cm past their contact', () => {
    const small = box([-0.05, 0.99], [-0.3, 2.65], [-0.05, 0.99]);

    expect(loosePairs([along, across, small])).toContain('0 and 1');
  });

  // A slit of 2 cm between two boxes, which a third one fills and overlaps on both sides.
  it('pass across a gap that lies inside a third box, and not where it sticks out', () => {
    const left = box([0, 1], [0, 1], [0, 1]);
    const right = box([1.02, 2], [0, 1], [0, 1]);
    const under = box([0.9, 1.1], [-0.1, 1.1], [-0.1, 1.1]);
    const short = box([0.9, 1.1], [-0.1, 1.1], [-0.1, 0.9]);

    expect(loosePairs([left, right])).toEqual(['0 and 1']);
    expect(loosePairs([left, right, under])).toEqual([]);
    expect(loosePairs([left, right, short])).toContain('0 and 1');
  });

  it('are named across two lists, with a cover from either', () => {
    const corner = box([-0.05, 1.05], [-0.3, 2.65], [-0.05, 1.05]);

    expect(loosePairsAcross([along], [across])).toEqual([[along, across]]);
    expect(loosePairsAcross([along, corner], [across])).toEqual([]);
    expect(loosePairsAcross([along], [across, corner])).toEqual([]);
    // Pairs within one list are not asked for.
    expect(loosePairsAcross([along, across], [])).toEqual([]);
  });

  // As before.
  it('are none where boxes meet by 5 cm or stand 5 cm apart', () => {
    const left = box([0, 1], [0, 1], [0, 1]);

    expect(loosePairs([left, box([0.95, 2], [0, 1], [0, 1])])).toEqual([]);
    expect(loosePairs([left, box([1.05, 2], [0, 1], [0, 1])])).toEqual([]);
    expect(loosePairs([left, box([1, 2], [0, 1], [0, 1])])).toEqual(['0 and 1']);
    expect(loosePairs([left, box([0.96, 2], [0, 1], [0, 1])])).toEqual(['0 and 1']);
    expect(loosePairs([left, box([1.04, 2], [0, 1], [0, 1])])).toEqual(['0 and 1']);
  });
});

describe('a doorway beside a box that it meets loosely', () => {
  const doorway = (from: number, to: number): RoomDoorway => {
    const { centre, size } = box([from, to], [-0.3, 2.65], [-0.15, 0.15]);
    return { centre, size, between: [0, 1], door: 'none' };
  };

  // A doorway is no solid box: what it holds, light and sight still go through.
  it('is named, though another doorway covers where they meet', () => {
    const room: Room = {
      ...entry(ROOMS, 'torch-room'),
      boxes: [
        box([-3, 3], [-0.3, 0], [-3, 3]),
        box([-3, -0.95], [-0.3, 2.65], [-0.5, 0.5]),
        box([0.95, 3], [-0.3, 2.65], [-0.5, -0.1]),
        // It touches the end of the doorway, and nothing solid covers that.
        box([1, 1.2], [-0.3, 2.65], [-0.15, 0.15]),
      ],
      pieces: [],
      doorways: [doorway(-1, 1), doorway(0.8, 1.4)],
    };
    const rule =
      DOORWAY_RULES["a doorway's box overlaps the walls beside it and the floor by 5 cm or more"];

    expect(rule?.(room, [])).toContain('doorway 0 meets a box loosely');
  });
});
