import type { LightSource } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createSim, type LightPlacement, step, TICKS_PER_SECOND } from '../src';
import { between, flickering, open, RUNS, seeds, source } from './fixtures';

const origin = { x: 0, y: 0, z: 0 };
const torch: LightPlacement = { source: flickering, position: origin };
const two: LightPlacement[] = [torch, { source: flickering, position: { x: 4, y: 1, z: 0 } }];

/** The brightness of every light after each tick. */
function trace(seed: number, lights: LightPlacement[], ticks = 600): number[][] {
  const sim = createSim({ seed, world: open, lights });
  return Array.from({ length: ticks }, () => {
    step(sim);
    return sim.lights.map((light) => light.brightness);
  });
}

function traceOfOne(seed: number, light: LightSource, ticks = 600): number[] {
  return trace(seed, [{ source: light, position: origin }], ticks).flat();
}

describe('the simulation', () => {
  it('counts whole ticks', () => {
    const sim = createSim({ seed: 1, world: open, lights: [] });
    expect(sim.tick).toBe(0);

    step(sim);
    step(sim);

    expect(sim.tick).toBe(2);
  });

  it('replays from its seed', async () => {
    await fc.assert(
      fc.property(seeds, (seed) => {
        expect(trace(seed, two)).toEqual(trace(seed, two));
      }),
      RUNS,
    );
  });

  // Pins the shape of the flicker as docs/design/light.md describes it. See also rng.test.ts.
  it('keeps the flicker of a seed from version to version', () => {
    const frames = traceOfOne(1, flickering, 160);

    expect([0, 9, 19, 39, 79, 159].map((frame) => frames[frame])).toMatchInlineSnapshot(`
      [
        1.1633624020629392,
        1.1530898185418503,
        0.885976669665681,
        1.215666172999247,
        1.0887134456175362,
        0.7970950126931313,
      ]
    `);
  });

  it('flickers differently under another seed', async () => {
    await fc.assert(
      fc.property(seeds, seeds, (a, b) => {
        fc.pre(a !== b);
        expect(trace(a, two)).not.toEqual(trace(b, two));
      }),
      RUNS,
    );
  });

  it('does not make two lights flicker in step', () => {
    const frames = trace(7, two);

    expect(frames.map(([first]) => first)).not.toEqual(frames.map(([, second]) => second));
  });

  it('leaves the flicker of the others alone when a light is added at the end', () => {
    const alone = trace(7, [torch]).flat();

    expect(trace(7, two).map(([first]) => first)).toEqual(alone);
  });

  it('keeps its own copy of where a light is', () => {
    const position = { x: 1, y: 2, z: 3 };
    const sim = createSim({ seed: 1, world: open, lights: [{ source: flickering, position }] });

    position.x = 9;

    expect(sim.lights[0]?.position).toEqual({ x: 1, y: 2, z: 3 });
  });

  it('gives no brightness to a light that is out', () => {
    const sim = createSim({ seed: 1, world: open, lights: [{ ...torch, lit: false }, torch] });
    const [out, lit] = sim.lights;

    for (let tick = 0; tick < 100; tick += 1) {
      expect(out).toMatchObject({ lit: false, brightness: 0 });
      expect(lit?.lit).toBe(true);
      expect(lit?.brightness).toBeGreaterThan(0);
      step(sim);
    }
  });
});

describe('flicker', () => {
  it('leaves a light steady without an amount or without a rate', () => {
    for (const flicker of [
      { amount: 0, perSecond: 3 },
      { amount: 0.5, perSecond: 0 },
    ]) {
      const light = source({ brightness: 0.8, flicker });

      expect(new Set(traceOfOne(3, light))).toEqual(new Set([0.8]));
    }
  });

  it('never adds or takes away more than its amount', async () => {
    await fc.assert(
      fc.property(
        seeds,
        between(0, 3),
        between(0, 1),
        between(0, 100),
        (seed, brightness, amount, perSecond) => {
          const light = source({ brightness, flicker: { amount, perSecond } });
          for (const level of traceOfOne(seed, light)) {
            expect(level).toBeGreaterThanOrEqual(brightness * (1 - amount));
            expect(level).toBeLessThanOrEqual(brightness * (1 + amount));
          }
        },
      ),
      RUNS,
    );
  });

  it('swings both above and below the brightness by at least half its amount', async () => {
    await fc.assert(
      fc.property(seeds, (seed) => {
        const levels = traceOfOne(seed, source({ flicker: { amount: 0.4, perSecond: 1.75 } }));

        expect(Math.max(...levels)).toBeGreaterThan(1.19);
        expect(Math.min(...levels)).toBeLessThan(0.81);
      }),
      RUNS,
    );
  });

  it('wavers `perSecond` cycles a second', async () => {
    const seconds = 20;
    await fc.assert(
      fc.property(seeds, between(0.5, 10), (seed, perSecond) => {
        const light = source({ flicker: { amount: 0.5, perSecond } });
        const levels = traceOfOne(seed, light, seconds * TICKS_PER_SECOND);
        // One upward crossing of the plain brightness in each cycle.
        const cycles = levels.filter(
          (level, tick) => level > 1 && (levels[tick - 1] ?? level) <= 1,
        ).length;

        // One cycle may be cut off at the ends. Swings differ in height, by up to a factor of 2,
        // which also moves a crossing by up to 0.11 of a cycle.
        expect(Math.abs(cycles - perSecond * seconds)).toBeLessThan(1.12);
      }),
      RUNS,
    );
  });

  it('changes smoothly from one tick to the next', () => {
    const levels = traceOfOne(5, flickering);
    const jumps = levels.slice(1).map((level, tick) => Math.abs(level - (levels[tick] ?? 0)));

    // The steepest step of a full swing, twice the amount, over a half cycle of 17 ticks.
    expect(Math.max(...jumps)).toBeLessThan(0.05);
  });
});
