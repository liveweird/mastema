// What a brain does while it is not fighting: it stands, looks, goes there, searches and walks back.
import { describe, expect, it } from 'vitest';

import { type Command, describeSenses, type Sim, type Stage } from '../../src';
import { givenTo, meeting, ordersOf, runFor, type Setting } from './scenes';

const placeOf = (sim: Sim, id: number) => {
  const { x, z } = sim.characters[id]?.position ?? { x: NaN, z: NaN };
  return { x, z };
};

const farFrom = (sim: Sim, id: number, x: number, z: number): number => {
  const at = placeOf(sim, id);
  return Math.hypot(at.x - x, at.z - z);
};

const stageOf = (sim: Sim, goblin: number, warrior: number): Stage | undefined =>
  describeSenses(sim, goblin).others[warrior]?.stage;

/** The cosine of how far it looks away from a point. */
function looksAt(sim: Sim, id: number, x: number, z: number): number {
  const { position, facing } = sim.characters[id] ?? {
    position: { x: 0, z: 0 },
    facing: { x: 0, z: 0 },
  };
  const far = Math.hypot(x - position.x, z - position.z);
  return ((x - position.x) * facing.x + (z - position.z) * facing.z) / far;
}

/** Steps until the goblin's senses say this, and gives the tick. */
function until(sim: Sim, stage: Stage, goblin: number, warrior: number): number {
  for (let tick = 0; tick < 2000; tick += 1) {
    if (stageOf(sim, goblin, warrior) === stage) return sim.tick;
    runFor(sim, 1);
  }
  throw new Error(`It is never ${stage}`);
}

/** In the dark, the Warrior 7 m behind the goblin: near enough to be heard walking, not seen. */
const BEHIND: Setting = { lights: [], warrior: { x: -7, facing: 0 } };

/** He takes a few steps and stands again. */
const steps =
  (warrior: number) =>
  (tick: number): Command[] =>
    tick === 1
      ? givenTo(warrior, [{ kind: 'move', x: 0, z: 1, pace: 'walk' }])
      : tick === 6
        ? givenTo(warrior, [{ kind: 'move', x: 0, z: 0, pace: 'walk' }])
        : [];

describe.each([false, true])('with the goblin listed first: %s', (goblinFirst) => {
  it('gives no command while it is unaware', () => {
    const { sim } = meeting({ ...BEHIND, goblinFirst });
    const given: Command[] = [];

    runFor(sim, 600, undefined, () => given.push(...ordersOf(sim)));

    expect(given).toEqual([]);
  });

  it('looks to where it heard something, and goes there after a second', () => {
    const { sim, goblin, warrior } = meeting({ ...BEHIND, goblinFirst });
    runFor(sim, 6, steps(warrior));
    expect(stageOf(sim, goblin, warrior)).toBe('suspicious');
    const place = { ...describeSenses(sim, goblin).others[warrior]?.place };

    // It turns, one reaction later, but does not go yet.
    runFor(sim, 60);
    expect(looksAt(sim, goblin, place.x ?? NaN, place.z ?? NaN)).toBeCloseTo(1, 6);
    expect(placeOf(sim, goblin)).toEqual({ x: 0, z: 0 });

    // A second after it learned of it: 1 + 12 + 60 ticks.
    runFor(sim, 10);
    expect(farFrom(sim, goblin, 0, 0)).toBeGreaterThan(0.1);
  });

  it('really goes and looks: it finds one who stands still in the dark', () => {
    const { sim, goblin, warrior } = meeting({ ...BEHIND, goblinFirst });
    runFor(sim, 6, steps(warrior));

    runFor(sim, 240);

    expect(stageOf(sim, goblin, warrior)).toBe('alerted');
  });

  it('searches where it last noticed him, gives up, and walks back to its post', () => {
    const { sim, goblin, warrior } = meeting({ ...BEHIND, goblinFirst });
    // One loud step, and he is gone: carried off, for nobody is that fast.
    runFor(sim, 6, steps(warrior));
    const place = { ...describeSenses(sim, goblin).others[warrior]?.place };
    const gone = sim.characters[warrior]?.position as { x: number };
    gone.x = 300;

    until(sim, 'searching', goblin, warrior);
    let nearest = Infinity;
    const looked = new Set<number>();
    while (stageOf(sim, goblin, warrior) === 'searching') {
      runFor(sim, 1);
      const far = farFrom(sim, goblin, place.x ?? NaN, place.z ?? NaN);
      nearest = Math.min(nearest, far);
      const { x = 0, z = 0 } = sim.characters[goblin]?.facing ?? {};
      if (far < 0.2) looked.add(Math.round((Math.atan2(z, x) * 180) / Math.PI / 20));
    }
    // It was there, and looked all about.
    expect(nearest).toBeLessThan(0.15);
    expect(looked.size).toBeGreaterThan(12);

    expect(stageOf(sim, goblin, warrior)).toBe('gaveUp');
    until(sim, 'unaware', goblin, warrior);
    runFor(sim, 120);
    expect(farFrom(sim, goblin, 0, 0)).toBeLessThanOrEqual(0.3);
    // And there it stands again.
    const given: Command[] = [];
    runFor(sim, 120, undefined, () => given.push(...ordersOf(sim)));
    expect(given).toEqual([]);
  });

  it('faces the way that it began once it is back at its post', () => {
    // It began facing +z, and comes home along +x.
    const { sim, goblin, warrior } = meeting({ ...BEHIND, goblinFirst, goblin: { facing: 90 } });
    runFor(sim, 6, steps(warrior));
    const gone = sim.characters[warrior]?.position as { x: number };
    gone.x = 300;

    until(sim, 'searching', goblin, warrior);
    until(sim, 'unaware', goblin, warrior);
    runFor(sim, 120);

    const { x, z } = sim.characters[goblin]?.facing ?? { x: NaN, z: NaN };
    expect((Math.atan2(z, x) * 180) / Math.PI).toBeGreaterThan(89);
    expect((Math.atan2(z, x) * 180) / Math.PI).toBeLessThan(91);
  });
});
