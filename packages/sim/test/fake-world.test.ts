import { describe, expect, it } from 'vitest';

import { FakeWorld } from '../src/testing/fake-world';

const pillar = new FakeWorld([{ centre: { x: 0, y: 1, z: 0 }, size: { x: 1, y: 2, z: 1 } }]);
const floor = new FakeWorld([{ centre: { x: 0, y: -0.05, z: 0 }, size: { x: 20, y: 0.1, z: 20 } }]);

describe('the fake world', () => {
  it('lets sight pass where nothing is in the way', () => {
    expect(pillar.lineOfSight({ x: -3, y: 1, z: 2 }, { x: 3, y: 1, z: 2 })).toBe(true);
    expect(pillar.lineOfSight({ x: -3, y: 3, z: 0 }, { x: 3, y: 3, z: 0 })).toBe(true);
  });

  it('stops sight at a box', () => {
    expect(pillar.lineOfSight({ x: -3, y: 1, z: 0 }, { x: 3, y: 1, z: 0 })).toBe(false);
    expect(pillar.lineOfSight({ x: -3, y: 1, z: -3 }, { x: 3, y: 1, z: 3 })).toBe(false);
  });

  it('ignores a box beyond either end of the line', () => {
    expect(pillar.lineOfSight({ x: -3, y: 1, z: 0 }, { x: -1, y: 1, z: 0 })).toBe(true);
    expect(pillar.lineOfSight({ x: 1, y: 1, z: 0 }, { x: 3, y: 1, z: 0 })).toBe(true);
  });

  it('sees a point on a surface, and along a surface', () => {
    expect(floor.lineOfSight({ x: 0, y: 2, z: 0 }, { x: 3, y: 0, z: 1 })).toBe(true);
    expect(floor.lineOfSight({ x: -3, y: 0, z: 0 }, { x: 3, y: 0, z: 0 })).toBe(true);
    expect(pillar.lineOfSight({ x: -3, y: 1, z: 0 }, { x: -0.5, y: 1, z: 0 })).toBe(true);
  });

  it('sees nothing from inside a box', () => {
    const inside = { x: 0, y: 1, z: 0 };

    expect(pillar.lineOfSight(inside, { x: 3, y: 1, z: 0 })).toBe(false);
    expect(pillar.lineOfSight(inside, inside)).toBe(false);
  });
});
