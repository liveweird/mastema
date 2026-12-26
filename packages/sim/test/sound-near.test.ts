// The way of a sound does not go by the order in which the near grid gives what it finds, of which it
// promises nothing: here it gives everything the other way round.
import type { RoomArea, RoomDoorway } from '@mastema/contracts';
import { describe, expect, it, vi } from 'vitest';

import type * as NearModule from '../src/near';
import { createSound, straightWay } from '../src/sound';

vi.mock('../src/near', async (original) => {
  const { createNear } = await original<typeof NearModule>();
  return {
    createNear: (...given: Parameters<typeof createNear>): NearModule.Near => {
      const near = createNear(...given);
      return {
        found: near.found,
        find: (...question) => {
          const count = near.find(...question);
          (near.found as Int32Array).subarray(0, count).reverse();
          return count;
        },
      };
    },
  };
});

const area = (from: number, to: number): RoomArea => ({
  centre: { x: (from + to) / 2, y: 3.5, z: 0 },
  size: { x: to - from, y: 9, z: 12 },
});

const doorway: RoomDoorway = {
  centre: { x: 0, y: 1.35, z: -3 },
  size: { x: 0.3, y: 3.3, z: 2 },
  between: [0, 1],
  door: 'shut',
};

describe('a point on the border of two areas', () => {
  it('counts for the first of the list, however the near grid gives them', () => {
    const sound = createSound([area(-10, 0), area(0, 10)], [doorway], 10);
    sound.work([1]);
    const border = { x: 0, y: 0, z: 0 };
    const first = { x: -3, y: 0, z: -1 };
    const second = { x: 4, y: 0, z: -1 };

    expect(sound.way(border, first)).toBe(straightWay(border, first));
    expect(sound.way(border, second)).toBeGreaterThan(straightWay(border, second) + 10);
  });
});
