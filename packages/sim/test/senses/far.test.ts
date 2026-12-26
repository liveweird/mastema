// Those who are far off: the senses leave out only work whose result is known, so at the very edge
// of what reaches anybody, everything is noticed as before (docs/milestones/m4.md, decision 5).
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  type CharacterSpawn,
  createSim,
  type LightPlacement,
  recall,
  type Sim,
  soundDistance,
  step,
} from '../../src';
import { createAwareness, recalledAt } from '../../src/senses';
import { isBeyond } from '../../src/senses/far';
import { hears } from '../../src/senses/hearing';
import { FakeWorld } from '../../src/testing/fake-world';
import { between, GOBLIN, open, RULES, RUNS, source, spawn, WARRIOR } from '../fixtures';
import { inside, known, lightOver, put, sceneOf, sense, sighted, split, utility } from './scenes';

/** One that no flame tells anything. */
const BLIND = { ...GOBLIN, sight: { ...GOBLIN.sight, flame: 0 } };

/** Both ways round: the one who notices is listed second, or first. */
const WAYS = [
  ['after the other', false],
  ['before the other', true],
] as const;

interface Two {
  readonly sim: Sim;
  /** The id of the one who notices, and of the one to be noticed. */
  readonly observer: number;
  readonly other: number;
}

function two(
  observerFirst: boolean,
  observer: CharacterSpawn,
  other: CharacterSpawn,
  lights: readonly LightPlacement[] = [],
): Two {
  const characters = observerFirst ? [observer, other] : [other, observer];
  const [mine, his] = observerFirst ? [0, 1] : [1, 0];
  const placed = lights.map((light) =>
    light.carriedBy === undefined ? light : { ...light, carriedBy: his },
  );
  const sim = createSim({ seed: 1, world: open, lights: placed, rules: RULES, characters });
  return { sim, observer: mine, other: his };
}

const stageOf = ({ sim, observer, other }: Two) => known(sim, observer, other).stage;

describe.each(WAYS)('listed %s', (_way, observerFirst) => {
  it.each([
    [26, true],
    [27, false],
  ])('a goblin %i m from a fight hears it: %s', (distance, heard) => {
    const scene = two(
      observerFirst,
      spawn(GOBLIN, distance, 0, 0, 'brain'),
      spawn(WARRIOR, 0, 0, 180),
    );
    const noise: number[] = [];
    noise[scene.other] = RULES.senses.noise.fighting;

    sense(scene.sim, noise);

    expect(known(scene.sim, scene.observer, scene.other).heard).toBe(heard);
    expect(stageOf(scene)).toBe(heard ? 'suspicious' : 'unaware');
  });

  it.each([
    ['in the dark', { lit: 14, dark: 30, around: 2 }, 180, 0],
    ['in full light', { lit: 30, dark: 6, around: 2 }, 180, 2],
    ['on every side', { lit: 14, dark: 6, around: 30 }, 0, 0],
  ])('one who sees 30 m %s sees so far, and no further', (_where, numbers, facing, brightness) => {
    for (const [distance, seen] of [
      [30, true],
      [30.001, false],
    ] as const) {
      const scene = two(
        observerFirst,
        spawn(sighted(numbers), distance, 0, facing, 'brain'),
        spawn(WARRIOR, 0, 0, 180),
        brightness > 0 ? [lightOver(0, 0, WARRIOR.height, brightness)] : [],
      );

      sense(scene.sim);

      expect(known(scene.sim, scene.observer, scene.other).seen).toBe(seen);
    }
  });

  // As an effect does, which may let one see ten times as far.
  it('one whose sight has grown since the run began sees as far as it now does', () => {
    const scene = two(observerFirst, spawn(GOBLIN, 40, 0, 180, 'brain'), spawn(WARRIOR, 0, 0, 180));
    sense(scene.sim);
    expect(stageOf(scene)).toBe('unaware');
    const observer = inside(scene.sim).characters[scene.observer];
    if (!observer) throw new Error('There is nobody to see');
    observer.stats.sight.dark = 40;

    sense(scene.sim);

    expect(known(scene.sim, scene.observer, scene.other).seen).toBe(true);
  });

  // The flame is 0.25 m nearer to the goblin than the feet of its bearer, and half a metre over them.
  it.each([
    [24.1, true],
    [24.4, false],
  ])('a torch in a hand is a sign of its bearer from %f m: %s', (distance, sign) => {
    const scene = two(
      observerFirst,
      spawn(GOBLIN, distance, 0, 0, 'brain'),
      spawn(WARRIOR, 0, 0, 0),
      [{ source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: 0 }],
    );

    step(scene.sim);

    expect(known(scene.sim, scene.observer, scene.other)).toMatchObject(
      sign ? { stage: 'suspicious', sense: 'sign' } : { stage: 'unaware', sense: 'none' },
    );
  });

  it.each([
    ['is put out and lit again by the other', true],
    ['is only put out', false],
  ])('a light that burned from the start and %s', (_what, relit) => {
    const lamp = { source: source(), position: { x: 0, y: 1.5, z: 3 } };
    const scene = two(observerFirst, spawn(GOBLIN, 20, 0, 0, 'brain'), spawn(WARRIOR, -40, 0, 0), [
      lamp,
    ]);
    const light = inside(scene.sim).lights[0];
    if (!light) throw new Error('There is no light');
    step(scene.sim);
    light.lit = false;
    step(scene.sim);
    expect(stageOf(scene)).toBe('unaware');
    if (relit) Object.assign(light, { lit: true, litBy: scene.other });

    step(scene.sim);

    expect(stageOf(scene)).toBe(relit ? 'suspicious' : 'unaware');
  });

  it('a torch that lands within earshot is heard there, however far the thrower is', () => {
    // It lands 10 m from the goblin, and is heard for 8 m times its hearing of 1.3.
    const scene = two(observerFirst, spawn(BLIND, 20, 0, 0, 'brain'), spawn(WARRIOR, 0, 0, 0), [
      { source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: 0 },
    ]);
    const { sim, observer, other } = scene;
    step(sim, [{ kind: 'aim', character: other, x: 20, z: 0 }]);
    step(sim, [{ kind: 'throw', character: other }]);
    const light = inside(sim).lights[0];
    if (!light) throw new Error('There is no light');
    while (light.landedAt < 0 && sim.tick < 120) {
      expect(stageOf(scene)).toBe('unaware');
      step(sim);
    }

    expect(light.position.x).toBeGreaterThan(9.6);
    expect(known(sim, observer, other)).toMatchObject({ heard: true, sense: 'hearing' });
    expect(known(sim, observer, other).place).toEqual(light.position);
  });

  it('what a brain reads is what was kept, also once a foe is forgotten and noticed again', () => {
    const reaction = 12;
    const scene = two(
      observerFirst,
      { ...spawn(BLIND, 3, 0, 0, 'brain'), personality: utility(reaction / 60) },
      spawn(WARRIOR, 0, 0, 0),
    );
    const { sim, observer, other } = scene;
    // Far off from the start, then heard, then long enough to be forgotten, and so once more.
    put(sim, other, -40, 0);
    const history = [createAwareness()];
    const stages = new Set<string>();
    const noise: number[] = [];
    for (let tick = 1; tick <= 2000; tick += 1) {
      noise[other] = 0;
      if (tick === 100 || tick === 1100) put(sim, other, -2, 0);
      if (tick === 101 || tick === 1101) put(sim, other, -40, 0);
      if (tick === 100 || tick === 1100) noise[other] = RULES.senses.noise.running;
      sense(sim, noise);
      history.push(known(sim, observer, other));
      stages.add(stageOf(scene));
      // What was written at the end of a tick can be read on the next at the soonest.
      expect(recalledAt(sim, observer, other)).toBe(Math.max(0, tick - reaction));
      const read = recall(sim, observer, other);
      const kept = history[recalledAt(sim, observer, other)];
      if (JSON.stringify(read) !== JSON.stringify(kept)) expect(read).toEqual(kept);
    }

    expect([...stages]).toEqual(['unaware', 'suspicious', 'searching', 'gaveUp']);
  });

  it('a body that lies far off is not found, and one that lies near is', () => {
    for (const [distance, found] of [
      [14, true],
      [15, false],
    ] as const) {
      const scene = sceneOf({
        world: new FakeWorld([]),
        lights: [lightOver(0, 0, WARRIOR.height, 2)],
        characters: observerFirst
          ? [spawn(GOBLIN, distance, 0, 180, 'brain'), spawn(WARRIOR, 0, 0)]
          : [spawn(WARRIOR, 0, 0), spawn(GOBLIN, distance, 0, 180, 'brain')],
      });
      const [observer, other] = observerFirst ? [0, 1] : [1, 0];
      const fallen = inside(scene).characters[other];
      if (!fallen) throw new Error('There is nobody to fall');
      fallen.dead = true;

      sense(scene);

      expect(known(scene, observer, other).fell).toBe(found ? 1 : 0);
    }
  });
});

// The senses leave out a pair that is beyond by the straight way, and so do not ask the doorways.
// That is right only while no way by doorways is shorter.
describe('along passages', () => {
  // The way by the doorway goes to it at 3 m and on from the floor: 15.2 m, where the straight way
  // is 15.7 m and a run carries 15.6 m.
  it('nor does one above a doorway, where the steps of a way by it would add up to less', () => {
    const sim = sceneOf(split(5, 'open'));
    put(sim, 0, 0, 0);
    put(sim, 1, 15.2, 0);
    const [other, observer] = inside(sim).characters;
    if (!other || !observer) throw new Error('There are two');
    observer.position.y = 3.9;
    other.noise = RULES.senses.noise.running;

    expect(isBeyond(observer, other, 0)).toBe(true);
    expect(hears(sim.world, observer, other)).toBe(false);
    expect(soundDistance(sim.world, other.position, observer.position)).toBeGreaterThan(15.6);
  });

  it('one who is beyond by the straight way hears nothing along any passage', async () => {
    let beyond = 0;
    await fc.assert(
      fc.property(
        between(-30, 30),
        between(0, 6),
        between(-30, 30),
        // Clear of where the two start.
        between(5, 12),
        fc.constantFrom('open' as const, 'shut' as const),
        (x, y, z, wall, door) => {
          const sim = sceneOf(split(wall, door));
          put(sim, 0, 0, 0);
          put(sim, 1, x, z);
          const [other, observer] = inside(sim).characters;
          if (!other || !observer) throw new Error('There are two');
          observer.position.y = y;
          other.noise = RULES.senses.noise.running;
          if (!isBeyond(observer, other, 0)) return;
          beyond += 1;

          if (hears(sim.world, observer, other)) expect.unreachable('it is beyond');
        },
      ),
      RUNS,
    );
    expect(beyond).toBeGreaterThan(50);
  });
});
