import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createHitPause, type HitPause } from '../src/feel/hit-pause';
import { createUpdate, MAX_TICKS_PER_FRAME } from '../src/loop';

/** An update that counts its ticks and keeps what it was told to draw. */
function counting(pause: HitPause = createHitPause(), onTick: (tick: number) => void = () => {}) {
  const run = { ticks: 0, parts: [] as number[], pause };
  const update = createUpdate(
    () => {
      run.ticks += 1;
      onTick(run.ticks);
    },
    (part) => run.parts.push(part),
    pause,
  );
  return { run, update };
}

const FRAME = 1 / 60;

describe('a hold', () => {
  it('delays the next tick by its length and drops none', async () => {
    const frame = fc.integer({ min: 1, max: 30_000 });
    const hold = fc.integer({ min: 0, max: 500_000 });
    await fc.assert(
      fc.property(fc.array(frame, { minLength: 1, maxLength: 100 }), hold, (frames, held) => {
        const { run, update } = counting();
        run.pause.hold(held / 1_000_000);
        let microseconds = 0;
        for (const length of frames) {
          update(length / 1_000_000);
          microseconds += length;

          const due = Math.floor((Math.max(0, microseconds - held) * 60) / 1_000_000 + 1e-6);
          expect(run.ticks).toBe(due);
        }
      }),
    );
  });

  it('runs no tick until it is over', () => {
    const { run, update } = counting();
    update(FRAME);
    run.pause.hold(0.07);

    for (let i = 0; i < 4; i++) update(FRAME);
    expect(run.ticks).toBe(1);
    expect(run.pause.held()).toBe(true);

    // 5 frames are 0.083 s: 0.013 s of the fifth are left for the run.
    update(FRAME);
    expect(run.pause.held()).toBe(false);
    update(FRAME);
    expect(run.ticks).toBe(2);
  });

  it('does not add up with another: the longest counts', () => {
    const pause = createHitPause();
    pause.hold(0.12);
    pause.hold(0.03);
    pause.hold(0.12);

    expect(pause.pass(0.1)).toBe(0);
    expect(pause.pass(0.1)).toBeCloseTo(0.08, 9);
  });

  it('is lengthened by a longer one that comes later, from then on', () => {
    const pause = createHitPause();
    pause.hold(0.05);
    pause.pass(0.04);
    pause.hold(0.1);

    expect(pause.pass(0.09)).toBe(0);
    expect(pause.pass(0.02)).toBeCloseTo(0.01, 9);
  });

  it('stops the rest of the ticks of the frame it was asked in, and loses none of them', () => {
    const { run, update } = counting(createHitPause(), (tick) => {
      if (tick === 1) run.pause.hold(0.05);
    });

    update(3 * FRAME);
    expect(run.ticks).toBe(1);
    // The picture shows the tick that has run, no further.
    expect(run.parts.at(-1)).toBe(1);

    update(0.05);
    expect(run.ticks).toBe(1);
    update(FRAME);
    expect(run.ticks).toBe(4);
    expect(run.ticks).toBeLessThanOrEqual(1 + MAX_TICKS_PER_FRAME);
  });

  it('keeps the part of a tick that was left over, so the picture holds still', () => {
    const { run, update } = counting();
    update(1.5 * FRAME);
    run.pause.hold(0.05);

    update(FRAME);
    update(FRAME);

    expect(run.parts[1]).toBeCloseTo(0.5, 6);
    expect(run.parts[2]).toBeCloseTo(0.5, 6);
  });

  it('is gone once cleared', () => {
    const pause = createHitPause();
    pause.hold(1);
    pause.clear();

    expect(pause.held()).toBe(false);
    expect(pause.pass(FRAME)).toBe(FRAME);
  });

  it.each([0, -1, Number.NaN])('takes a frame of %s seconds as no time at all', (seconds) => {
    const pause = createHitPause();
    pause.hold(0.05);

    expect(pause.pass(seconds)).toBe(0);
    expect(pause.pass(0.05)).toBe(0);
    expect(pause.held()).toBe(false);
  });
});
