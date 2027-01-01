import { describe, expect, it } from 'vitest';

import { burstAt, type DustSpace, dustAt, emberAt, type SpeckShown } from '../src/render/specks';

const blank = (): SpeckShown => ({ x: 0, y: 0, z: 0, size: 0, strength: 0, age: 0 });
const SEEDS = [0, 1, 7, 65];
const TICKS = Array.from({ length: 900 }, (_, i) => i * 7);

describe('an ember of a burst', () => {
  const at = (index: number, share: number): SpeckShown => burstAt(2, 5, index, share, blank());
  const OF = Array.from({ length: 48 }, (_, i) => i);

  it('flies from the flame outwards, no farther than its reach, and is dark at the end', () => {
    for (const index of OF) {
      let before = 0;
      for (let share = 0; share < 1; share += 0.05) {
        const { x, z, strength } = at(index, share);
        const out = Math.hypot(x, z);
        expect(out).toBeGreaterThanOrEqual(before);
        expect(out).toBeLessThanOrEqual(2);
        expect(strength).toBeGreaterThan(0);
        before = out;
      }
      const first = at(index, 0);
      expect(Math.hypot(first.x, first.y, first.z)).toBe(0);
      expect(at(index, 1).strength).toBe(0);
    }
  });

  it('goes every way, and some of them most of the reach', () => {
    const ends = OF.map((index) => at(index, 1));

    expect(ends.some(({ x }) => x > 0.5)).toBe(true);
    expect(ends.some(({ x }) => x < -0.5)).toBe(true);
    expect(ends.some(({ z }) => z > 0.5)).toBe(true);
    expect(ends.some(({ z }) => z < -0.5)).toBe(true);
    expect(Math.max(...ends.map(({ x, z }) => Math.hypot(x, z)))).toBeGreaterThan(1.7);
  });
});

describe('an ember', () => {
  const FIRE = { radius: 0.5, from: 0.1, to: 1.6 };
  const at = (seed: number, index: number, tick: number): SpeckShown =>
    emberAt(FIRE, seed, index, tick / 60, blank());

  it('never leaves the space over its flame', () => {
    for (const seed of SEEDS) {
      for (const tick of TICKS) {
        const { x, y, z } = at(seed, tick % 20, tick);
        const inside = Math.hypot(x, z) <= FIRE.radius && y >= FIRE.from && y <= FIRE.to;
        if (!inside) expect({ x, y, z, tick }).toBe('inside');
      }
    }
  });

  it('is the same for the same tick', () => {
    for (const tick of [0, 120, 54_321]) expect(at(3, 5, tick)).toEqual(at(3, 5, tick));
  });

  it('comes and goes without a jump: it is dark when it begins anew', () => {
    let restarts = 0;
    for (let tick = 1; tick < 2000; tick++) {
      const before = at(2, 4, tick - 1);
      const now = at(2, 4, tick);
      if (now.age >= before.age) {
        expect(Math.hypot(now.x - before.x, now.y - before.y, now.z - before.z)).toBeLessThan(0.1);
        continue;
      }
      restarts += 1;
      expect(before.strength).toBeLessThan(0.1);
      expect(now.strength).toBeLessThan(0.35);
    }
    expect(restarts).toBeGreaterThan(5);
  });

  it('is not always there, and no two take the same way', () => {
    const lives = Array.from({ length: 40 }, (_, index) => at(1, index, 300));
    const alight = lives.filter(({ strength }) => strength > 0);
    expect(alight.length).toBeGreaterThan(5);
    expect(alight.length).toBeLessThan(35);
    expect(new Set(alight.map(({ x }) => x)).size).toBe(alight.length);
  });
});

describe('dust in a shaft', () => {
  const lean = Math.hypot(0.3, 6.5, 0.8);
  const SHAFT: DustSpace = {
    from: { x: -1, y: 6.5, z: 2 },
    axis: { x: 0.3 / lean, y: -6.5 / lean, z: 0.8 / lean },
    length: lean,
    slope: Math.tan((11 * Math.PI) / 180),
  };
  const at = (seed: number, index: number, tick: number): SpeckShown =>
    dustAt(SHAFT, seed, index, tick / 60, blank());

  it('never leaves its shaft, nor shows below the floor', () => {
    for (const seed of SEEDS) {
      for (const tick of TICKS) {
        const { x, y, z, strength } = at(seed, tick % 90, tick);
        const from = { x: x - SHAFT.from.x, y: y - SHAFT.from.y, z: z - SHAFT.from.z };
        const along = from.x * SHAFT.axis.x + from.y * SHAFT.axis.y + from.z * SHAFT.axis.z;
        const off = Math.sqrt(Math.max(0, from.x ** 2 + from.y ** 2 + from.z ** 2 - along ** 2));
        const inside = along >= 0 && along <= SHAFT.length && off <= along * SHAFT.slope + 1e-9;
        if (!inside || (y < 0 && strength > 0)) expect({ x, y, z, along, off }).toBe('inside');
      }
    }
  });

  it('is the same for the same tick, and drifts slowly', () => {
    let farthest = 0;
    for (let tick = 1; tick < 1500; tick++) {
      const before = at(1, 8, tick - 1);
      const now = at(1, 8, tick);
      expect(now).toEqual(at(1, 8, tick));
      // Where it begins anew it cannot be seen.
      if (now.strength > 0 && before.strength > 0) {
        farthest = Math.max(
          farthest,
          Math.hypot(now.x - before.x, now.y - before.y, now.z - before.z),
        );
      }
    }
    // Under 30 cm a second.
    expect(farthest).toBeGreaterThan(0);
    expect(farthest).toBeLessThan(0.3 / 60);
  });

  it('stays dim near the light, where the beam does not show yet', () => {
    for (let index = 0; index < 200; index++) {
      const { y, strength } = at(4, index, 77);
      if (y > 6) expect(strength).toBe(0);
    }
  });
});
