import type { LightSource } from '@mastema/contracts';
import { createSim, step } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createAccumulator, createUpdate, MAX_TICKS_PER_FRAME, stepTo } from '../src/loop';

/** The longest frame that never owes more ticks than one frame may run. */
const LONGEST_MICROSECONDS = 83_000;

const FLAME: LightSource = {
  id: 'test-flame',
  colour: [1, 1, 1],
  brightness: 1,
  reach: 10,
  flicker: { amount: 0.2, perSecond: 2 },
  canBePutOut: true,
  castsShadows: true,
};

const newSim = () =>
  createSim({
    seed: 5,
    world: new FakeWorld([]),
    lights: [{ source: FLAME, position: { x: 0, y: 0, z: 0 } }],
  });

describe('the accumulator', () => {
  it('gives one tick for a frame of a sixtieth of a second', () => {
    const ticksDue = createAccumulator();

    expect(Array.from({ length: 60 }, () => ticksDue(1 / 60))).toEqual(Array(60).fill(1));
  });

  it('carries a part of a tick over to the next frame', () => {
    const ticksDue = createAccumulator();

    expect([1, 2, 3, 4].map(() => ticksDue(1 / 120))).toEqual([0, 1, 0, 1]);
  });

  it('runs at most five ticks a frame and drops the rest', () => {
    const ticksDue = createAccumulator();

    expect(MAX_TICKS_PER_FRAME).toBe(5);
    expect(ticksDue(1)).toBe(5);
    // Nothing is owed from the long frame.
    expect(ticksDue(1 / 60)).toBe(1);
    expect(ticksDue(0)).toBe(0);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'takes a frame of %s seconds as no time at all',
    (seconds) => {
      const ticksDue = createAccumulator();

      expect(ticksDue(seconds)).toBe(0);
      expect(ticksDue(1 / 60)).toBe(1);
    },
  );

  it('counts the same ticks however the time is split into frames', async () => {
    const frame = fc.integer({ min: 1, max: LONGEST_MICROSECONDS });
    await fc.assert(
      fc.property(fc.array(frame, { minLength: 1, maxLength: 200 }), (frames) => {
        const ticksDue = createAccumulator();
        let ticks = 0;
        let microseconds = 0;
        for (const length of frames) {
          ticks += ticksDue(length / 1_000_000);
          microseconds += length;
        }

        expect(ticks).toBe(Math.floor((microseconds * 60) / 1_000_000));
      }),
    );
  });
});

describe('the update before each frame', () => {
  it.each([60, 120, 144])('runs 60 ticks a second on a display of %s Hz', (hertz) => {
    const sim = newSim();
    const update = createUpdate(sim, () => undefined);

    for (let frame = 0; frame < 2 * hertz; frame++) update(1 / hertz);

    expect(sim.tick).toBe(120);
  });

  it('brings the picture up to the ticks it has just run', () => {
    const sim = newSim();
    const followed: number[] = [];
    const update = createUpdate(sim, () => followed.push(sim.tick));

    for (const seconds of [1 / 60, 2 / 60, 0, 1 / 60]) update(seconds);

    expect(followed).toEqual([1, 3, 3, 4]);
  });
});

describe('stepTo', () => {
  it('brings the run to exactly that tick, as stepping one by one would', () => {
    const jumped = newSim();
    const walked = newSim();

    stepTo(jumped, 90);
    for (let i = 0; i < 90; i++) step(walked);

    expect(jumped.tick).toBe(90);
    expect(jumped.lights[0]?.brightness).toBe(walked.lights[0]?.brightness);
  });

  it('leaves a run that is already there as it is', () => {
    const sim = newSim();
    stepTo(sim, 7);
    const brightness = sim.lights[0]?.brightness;

    stepTo(sim, 7);

    expect(sim.tick).toBe(7);
    expect(sim.lights[0]?.brightness).toBe(brightness);
  });

  it('refuses to go back', () => {
    const sim = newSim();
    stepTo(sim, 7);

    expect(() => {
      stepTo(sim, 6);
    }).toThrow('A run only goes forward: it is at tick 7, and tick 6 is past');
    expect(sim.tick).toBe(7);
  });

  it.each([1.5, -1, Number.NaN, Number.POSITIVE_INFINITY])('refuses %s as a tick', (tick) => {
    expect(() => {
      stepTo(newSim(), tick);
    }).toThrow('A tick is a whole number from 0');
  });
});
