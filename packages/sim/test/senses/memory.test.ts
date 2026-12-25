// The ring: what a brain reads is what its senses showed `reaction` ticks ago.
import { expect, it } from 'vitest';
import * as fc from 'fast-check';

import { awareness, createSim, describeSenses, hashSim, recall, type Sim } from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import { between, GOBLIN as SEEN_LATE, RULES, RUNS, spawn, WARRIOR } from '../fixtures';
import { ARENA, orders, walk } from '../walks';
import { inside, known, sceneOf, sense, put, utility } from './scenes';

/** One whom the dark does not hinder: late.test.ts has the rule for that. */
const GOBLIN = { ...SEEN_LATE, sight: { ...SEEN_LATE.sight, readsLate: 0 } };
const world = new FakeWorld(ARENA.boxes);

/** The goblin learns of things `seconds` late, the Warrior has a dummy's personality. */
const late = (seconds: number, facing = 0): Sim =>
  createSim({
    seed: 1,
    world,
    lights: [],
    rules: RULES,
    characters: [
      spawn(WARRIOR, -2, -2, facing),
      { ...spawn(GOBLIN, 2, 2.5, 180, 'brain'), personality: utility(seconds) },
    ],
  });

it('takes the reaction of the personality, and none where it has none', () => {
  const sim = late(0.2);

  expect(describeSenses(sim, 0).reaction).toBe(0);
  expect(describeSenses(sim, 1).reaction).toBe(12);
});

// Thousands of ticks each: quick alone, and several times slower beside the rest of `make check`.
it('gives what was noticed `reaction` ticks ago', async () => {
  const met = { ticks: 0, changed: 0 };
  await fc.assert(
    fc.property(
      orders,
      between(0, 360),
      fc.constantFrom(0, 1 / 60, 0.05, 0.2, 0.28),
      (given, facing, seconds) => {
        const sim = late(seconds, facing);
        const reaction = Math.round(seconds * 60);
        // By tick, as they were then.
        const then = [[known(sim, 0, 1), known(sim, 1, 0)]];
        expect(recall(sim, 1, 0)).toEqual(then[0]?.[1]);

        walk(sim, given, ARENA.spots, () => {
          then[sim.tick] = [known(sim, 0, 1), known(sim, 1, 0)];
          const before = then[Math.max(0, sim.tick - reaction)];

          expect(recall(sim, 1, 0)).toEqual(before?.[1]);
          // The Warrior has no reaction: it gets what there is now.
          expect(recall(sim, 0, 1)).toEqual(then[sim.tick]?.[0]);
          met.ticks += 1;
          if (reaction > 0 && JSON.stringify(before?.[1]) !== JSON.stringify(then[sim.tick]?.[1])) {
            met.changed += 1;
          }
        });
      },
    ),
    RUNS,
  );
  expect(met.changed).toBeGreaterThan(1000);
});

it('still has it when the brains of the next tick ask', () => {
  const sim = sceneOf({
    characters: [
      spawn(WARRIOR, -20, 0, 0),
      { ...spawn(GOBLIN, 0, 0, 180, 'brain'), personality: utility(0.05) },
    ],
  });
  for (let tick = 1; tick <= 20; tick += 1) {
    put(sim, 0, -tick, 0);
    sense(sim, [20]);
  }

  // The brains of tick 21 run before the senses of tick 21, and ask for tick 18.
  inside(sim).tick = 21;

  expect(recall(sim, 1, 0).place.x).toBe(-18);
});

it('holds copies, and makes no new one after the start', () => {
  const sim = late(0.2);
  const records = () => {
    const { now, ring } = inside(sim).senses[1] ?? { now: [], ring: [] };
    return [now, ...ring].flatMap((list) =>
      list.flatMap((record) => (record ? [record, record.place, record.facing] : [])),
    );
  };
  const start = records();
  expect(start).toHaveLength(3 * 14);
  expect(new Set(start).size).toBe(start.length);

  for (let tick = 0; tick < 100; tick += 1) {
    put(sim, 0, -2 + tick / 100, -2);
    sense(sim, [6]);
  }

  records().forEach((record, index) => {
    expect(record).toBe(start[index]);
  });
  const old = structuredClone(recall(sim, 1, 0));
  const live = inside(sim).senses[1]?.now[0];
  if (!live) throw new Error('No record');
  (live.place as { x: number }).x = 99;
  (live.facing as { x: number }).x = 99;
  expect(recall(sim, 1, 0)).toEqual(old);
});

it('gives a brain a copy, which stays as it was', () => {
  const sim = late(0.2);
  for (let tick = 1; tick <= 40; tick += 1) {
    put(sim, 0, -2 - tick / 10, -2);
    sense(sim, [20]);
  }
  const kept = recall(sim, 1, 0);
  const then = structuredClone(kept);

  // The ring writes over the slot that was read, and then over all the others.
  for (let tick = 1; tick <= 20; tick += 1) {
    put(sim, 0, 5, -2);
    sense(sim, [20]);
    expect(kept).toEqual(then);
  }
});

// The picture asks on every frame, for the present and not for what was a reaction ago.
it('gives the picture the present, the same record on every call', () => {
  const sim = late(0.2);
  const record = awareness(sim, 1, 0);
  for (let tick = 1; tick <= 40; tick += 1) {
    put(sim, 0, -2 + tick / 10, -2, 45);
    sense(sim, [tick % 8]);

    expect(awareness(sim, 1, 0)).toBe(record);
    expect(record).toEqual(describeSenses(sim, 1).others[0]);
    expect(awareness(sim, 0, 1)).toEqual(describeSenses(sim, 0).others[1]);
  }
  expect(recall(sim, 1, 0)).not.toEqual(record);
});

it('is counted by the hash', () => {
  const sim = late(0.2);
  sense(sim, [6]);
  const before = hashSim(sim);
  const slot = inside(sim).senses[1]?.ring[1]?.[0];
  if (!slot) throw new Error('No slot');
  slot.tick += 1;

  expect(hashSim(sim)).not.toBe(before);
});

it('keeps nothing of itself or of nobody', () => {
  const sim = late(0.2);

  for (const ask of [recall, awareness]) {
    expect(() => ask(sim, 1, 1)).toThrow('keeps nothing');
    expect(() => ask(sim, 1, 2)).toThrow('keeps nothing');
    expect(() => ask(sim, 2, 0)).toThrow('no character');
  }
});
