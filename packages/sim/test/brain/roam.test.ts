// One that roams goes to look for enemies it knows nothing of.
import { describe, expect, it } from 'vitest';

import { type Box, describeSenses, type Sim } from '../../src';

import { FakeWorld } from '../../src/testing/fake-world';
import { meeting, ordersOf, personalityOf, runFor, type Setting } from './scenes';

const box = (x: number, z: number, width: number, depth: number): Box => ({
  centre: { x, y: 1, z },
  size: { x: width, y: 3, z: depth },
});

/** Four walls round 12 by 12 m, and a pillar in the middle of its way. */
const ROOM = new FakeWorld([
  box(6.5, 0, 1, 14),
  box(-6.5, 0, 1, 14),
  box(0, 6.5, 14, 1),
  box(0, -6.5, 14, 1),
  box(2, 0, 1, 1),
]);

/** In the dark. The Warrior stands far outside, so that nobody is ever noticed. */
const ALONE: Setting = {
  world: ROOM,
  lights: [],
  warrior: { x: 400 },
  goblin: { x: -3, z: 0, facing: 0 },
  personality: personalityOf({ roams: true }),
};

const placeOf = (sim: Sim, id: number) => {
  const { x, z } = sim.characters[id]?.position ?? { x: NaN, z: NaN };
  return { x, z };
};

/** The squares of 3 m that it has been in after so many ticks. */
function visited(setting: Setting, ticks: number): Set<string> {
  const { sim, goblin } = meeting(setting);
  const squares = new Set<string>();
  runFor(sim, ticks, undefined, () => {
    const { x, z } = placeOf(sim, goblin);
    squares.add(`${String(Math.floor(x / 3))},${String(Math.floor(z / 3))}`);
  });
  return squares;
}

describe('one that roams', () => {
  it('sets out the way it faces, at a walk, and looks where it goes', () => {
    const { sim, goblin } = meeting(ALONE);

    runFor(sim, 45);

    expect(placeOf(sim, goblin).x).toBeCloseTo(-3 + 3.4 * (45 / 60), 9);
    expect(placeOf(sim, goblin).z).toBe(0);
    expect(sim.characters[goblin]?.intent.pace).toBe('walk');
    expect(sim.characters[goblin]?.facing.x).toBeCloseTo(1, 9);
  });

  it('sees most of a room within a minute, with every seed', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      // 16 squares in all.
      expect(visited({ ...ALONE, seed }, 3600).size, String(seed)).toBeGreaterThanOrEqual(10);
    }
  });

  it('goes another way with another seed, and the same way with the same', () => {
    const endOf = (seed: number) => {
      const { sim, goblin } = meeting({ ...ALONE, seed });
      runFor(sim, 1200);
      return placeOf(sim, goblin);
    };

    expect(endOf(1)).toEqual(endOf(1));
    expect(endOf(1)).not.toEqual(endOf(2));
  });

  it('gives no order that depends on one it knows nothing of', () => {
    const ordersWith = (x: number) => {
      const { sim } = meeting({ ...ALONE, warrior: { x, z: 30 } });
      const given: unknown[] = [];
      runFor(sim, 900, undefined, () => given.push(ordersOf(sim)));
      return given;
    };

    expect(ordersWith(400)).toEqual(ordersWith(-90));
  });

  it('fights whoever it finds', () => {
    const { sim, goblin, warrior } = meeting({
      world: ROOM,
      personality: personalityOf({ roams: true }),
      warrior: { x: 4, z: 4, facing: 0 },
      goblin: { x: -3, z: 0, facing: 180 },
    });

    const stages = new Set<string | undefined>();
    runFor(sim, 1200, undefined, () => {
      stages.add(describeSenses(sim, goblin).others[warrior]?.stage);
    });

    expect(stages).toContain('unaware');
    expect(stages).toContain('alerted');
    // He stood still.
    expect(sim.characters[warrior]?.dead).toBe(true);
  });

  it('looks on once it has given up, and does not walk back to its post', () => {
    const { sim, goblin, warrior } = meeting({
      ...ALONE,
      warrior: { x: 0, z: -2, facing: 0 },
      goblin: { x: -5, z: -5, facing: 270 },
    });
    // He takes a step, is heard, and is gone.
    runFor(sim, 6, () => [{ kind: 'move', character: warrior, x: 0, z: 1, pace: 'walk' }]);
    Object.assign(sim.characters[warrior]?.position ?? {}, { x: 400 });
    let gaveUp = 0;
    const squares = new Set<string>();
    runFor(sim, 3600, undefined, () => {
      if (describeSenses(sim, goblin).others[warrior]?.stage !== 'gaveUp') return;
      gaveUp += 1;
      const { x, z } = placeOf(sim, goblin);
      squares.add(`${String(Math.floor(x / 3))},${String(Math.floor(z / 3))}`);
    });

    expect(gaveUp).toBeGreaterThan(600);
    expect(squares.size).toBeGreaterThanOrEqual(6);
  });
});
