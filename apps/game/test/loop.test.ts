import type { LightSource } from '@mastema/contracts';
import { createSim, step } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createHitPause } from '../src/feel/hit-pause';
import {
  createAccumulator,
  createAutoDraw,
  createStart,
  createUpdate,
  MAX_TICKS_PER_FRAME,
  stepTo,
} from '../src/loop';

/** The longest frame that never owes more ticks than one frame may run. */
const LONGEST_MICROSECONDS = 83_000;

const FLAME: LightSource = {
  id: 'test-flame',
  colour: [1, 1, 1],
  brightness: 1,
  reach: 10,
  flicker: { amount: 0.2, perSecond: 2 },
  castsShadows: true,
  shape: { kind: 'point' },
  drawnAs: 'flame',
  putOut: null,
  kindle: null,
  burns: null,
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

  it('says how much of a tick is left over', () => {
    const ticksDue = createAccumulator();

    const left = [1 / 120, 1 / 120, 1 / 240].map((seconds) => {
      ticksDue(seconds);
      return ticksDue.left();
    });

    expect(left[0]).toBeCloseTo(0.5, 6);
    expect(left[1]).toBeCloseTo(0, 6);
    expect(left[2]).toBeCloseTo(0.25, 6);
  });

  it('keeps the part left over between 0 and 1, however the frames fall', async () => {
    const frame = fc.integer({ min: 0, max: 200_000 });
    await fc.assert(
      fc.property(fc.array(frame, { minLength: 1, maxLength: 200 }), (frames) => {
        const ticksDue = createAccumulator();
        for (const length of frames) {
          ticksDue(length / 1_000_000);

          expect(ticksDue.left()).toBeGreaterThanOrEqual(0);
          expect(ticksDue.left()).toBeLessThan(1);
        }
      }),
    );
  });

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
    const update = createUpdate(
      () => {
        step(sim);
      },
      () => undefined,
    );

    for (let frame = 0; frame < 2 * hertz; frame++) update(1 / hertz);

    expect(sim.tick).toBe(120);
  });

  it('draws after the ticks it has just run, with the part of a tick left over', () => {
    const sim = newSim();
    const drawn: (readonly [number, number])[] = [];
    const update = createUpdate(
      () => {
        step(sim);
      },
      (part) => drawn.push([sim.tick, Math.round(part * 100) / 100]),
    );

    for (const seconds of [1 / 60, 2 / 60, 0, 1 / 120, 1 / 120]) update(seconds);

    expect(drawn).toEqual([
      [1, 0],
      [3, 0],
      [3, 0],
      [3, 0.5],
      [4, 0],
    ]);
  });
});

describe('the start of a run', () => {
  const started = () => {
    const sim = newSim();
    const drawn: number[] = [];
    const update = createUpdate(
      () => {
        step(sim);
      },
      () => drawn.push(sim.tick),
    );
    return { drawn, start: createStart(update) };
  };

  it('draws the first tick over and over until the run begins, and then goes on from there', () => {
    const { drawn, start } = started();

    for (const seconds of [1 / 60, 5, 1 / 60]) start.update(seconds);
    expect(drawn).toEqual([0, 0, 0]);

    start.begin();
    // The time that it stood still is not caught up.
    for (const seconds of [1 / 60, 1 / 60]) start.update(seconds);
    expect(drawn).toEqual([0, 0, 0, 1, 2]);
  });
});

describe('a halted run', () => {
  const FRAME = 1 / 60;

  function halting() {
    const sim = newSim();
    const pause = createHitPause();
    const slowed: number[] = [];
    let halted = false;
    const update = createUpdate(
      () => {
        step(sim);
      },
      () => undefined,
      pause,
      (seconds) => {
        slowed.push(seconds);
        return seconds;
      },
    );
    const start = createStart(update, () => halted);
    const frames = (count: number, seconds = FRAME): void => {
      for (let frame = 0; frame < count; frame++) start.update(seconds);
    };
    const halt = (now: boolean): void => {
      halted = now;
    };
    return { sim, pause, slowed, start, frames, halt };
  }

  it('runs no tick, and owes none when it goes on', () => {
    const { sim, start, frames, halt } = halting();
    start.begin();
    frames(3);

    halt(true);
    frames(600);
    frames(1, 30);
    expect(sim.tick).toBe(3);
    halt(false);
    frames(1);

    expect(sim.tick).toBe(4);
  });

  it('lets no time through to the hit pause and the slowed time, which so stand still', () => {
    const { sim, pause, slowed, start, frames, halt } = halting();
    start.begin();
    pause.hold(3 * FRAME);
    frames(1);

    halt(true);
    frames(60);

    expect(slowed.slice(1).every((seconds) => seconds === 0)).toBe(true);
    expect(pause.held()).toBe(true);
    halt(false);
    frames(1);
    expect(sim.tick).toBe(0);
    frames(2);
    expect(sim.tick).toBe(1);
  });

  it('stays at its first tick where it was halted before it began', () => {
    const { sim, start, frames, halt } = halting();

    halt(true);
    frames(5);
    start.begin();
    frames(5);
    expect(sim.tick).toBe(0);
    halt(false);
    frames(2);

    expect(sim.tick).toBe(2);
  });
});

describe('a picture that draws by itself', () => {
  function drawing(paused = false) {
    const screen = { autoRender: true, renderNextFrame: false };
    let halted = false;
    const auto = createAutoDraw(screen, paused, () => halted);
    const halt = (now: boolean): void => {
      halted = now;
      auto.follow();
    };
    return { screen, auto, halt };
  }

  it('does not before it is built, nor paused', () => {
    const { screen, auto } = drawing();
    expect(screen.autoRender).toBe(false);
    auto.built();
    expect(screen.autoRender).toBe(true);

    const paused = drawing(true);
    paused.auto.built();
    expect(paused.screen.autoRender).toBe(false);
  });

  it('is drawn once more as it halts, and goes on drawing after', () => {
    const { screen, auto, halt } = drawing();
    auto.built();

    halt(true);
    expect(screen).toEqual({ autoRender: false, renderNextFrame: true });
    halt(false);

    expect(screen.autoRender).toBe(true);
  });

  // What is drawn during the build would undo it.
  it('neither starts nor is drawn by a halt that comes and goes before it is built', () => {
    const { screen, halt } = drawing();

    halt(true);
    halt(false);

    expect(screen).toEqual({ autoRender: false, renderNextFrame: false });
  });

  it('does not start as it is built while halted', () => {
    const { screen, auto, halt } = drawing();
    halt(true);

    auto.built();

    expect(screen.autoRender).toBe(false);
    halt(false);
    expect(screen.autoRender).toBe(true);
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

  it('moves the run on as it is told to', () => {
    const sim = newSim();
    const ticks: number[] = [];

    stepTo(sim, 3, () => {
      step(sim);
      ticks.push(sim.tick);
    });

    expect(ticks).toEqual([1, 2, 3]);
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
