// In poor light a brain reads later what it sees (decision 37 of docs/milestones/m3.md).
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { recall, type Sim } from '../../src';
import { recalledAt } from '../../src/senses';
import { between, GOBLIN, RUNS, spawn, WARRIOR } from '../fixtures';
import { inside, known, lightOver, put, sceneOf, sense, utility } from './scenes';

const REACTION = 12;
const LATE = 9;
/** One that reads 0.15 s later in the dark. */
const OWL = { ...GOBLIN, sight: { ...GOBLIN.sight, readsLate: LATE / 60 } };

/** The Warrior at the origin, under a light of this brightness, and the one that reads him. */
function under(brightness: number): Sim {
  return sceneOf({
    lights: [lightOver(0, 0, WARRIOR.height, brightness)],
    characters: [
      spawn(WARRIOR, 0, 0),
      { ...spawn(OWL, 3, 0, 180, 'brain'), personality: utility(REACTION / 60) },
    ],
  });
}

/** Changes the light over him. */
function shine(sim: Sim, brightness: number): void {
  const [light] = inside(sim).lights;
  if (light) light.brightness = brightness;
}

/** How many ticks ago what it reads now was so. */
const age = (sim: Sim): number => sim.tick - recalledAt(sim, 1, 0);

describe('reading in poor light', () => {
  it.each([
    [0, LATE],
    [0.255, 5],
    [0.52, 0],
    [1, 0],
  ])('under a light of %f it reads %i ticks later', (brightness, later) => {
    const sim = under(brightness);
    for (let tick = 0; tick < 60; tick += 1) {
      put(sim, 0, tick / 100, 0);
      sense(sim);
    }

    expect(age(sim)).toBe(REACTION + later);
    expect(recall(sim, 1, 0).tick).toBe(sim.tick - REACTION - later);
  });

  it('does not hinder it in knowing of one it only hears', () => {
    const sim = under(0);
    for (let tick = 0; tick < 60; tick += 1) {
      // Behind it, and out of its cone.
      put(sim, 0, 9, 0);
      sense(sim, [20]);
    }

    expect(known(sim, 1, 0)).toMatchObject({ seen: false, heard: true });
    expect(age(sim)).toBe(REACTION);
  });

  it('never tells it again of a time before that of which it knew', async () => {
    const met = { stood: 0, leapt: 0 };
    await fc.assert(
      fc.property(fc.array(between(0, 1), { minLength: 20, maxLength: 60 }), (levels) => {
        const sim = under(1);
        for (let tick = 0; tick < REACTION + LATE; tick += 1) sense(sim);
        let last = recalledAt(sim, 1, 0);
        for (const level of levels) {
          shine(sim, level);
          sense(sim);
          const now = recalledAt(sim, 1, 0);
          expect(now).toBeGreaterThanOrEqual(last);
          expect(age(sim)).toBeGreaterThanOrEqual(REACTION);
          expect(age(sim)).toBeLessThanOrEqual(REACTION + LATE);
          expect(recall(sim, 1, 0).tick).toBe(now);
          if (now === last) met.stood += 1;
          if (now > last + 1) met.leapt += 1;
          last = now;
        }
      }),
      RUNS,
    );
    expect(met.stood).toBeGreaterThan(100);
    expect(met.leapt).toBeGreaterThan(100);
  });
});
