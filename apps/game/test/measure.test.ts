import { step } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { createRecorder, lineOf, percentile, walkAt } from '../src/debug/measure';
import type { Bench } from '../src/debug/reports';
import { createFight } from '../src/duel';
import { boxesOf } from '../src/world/pieces';
import { withoutBrains } from './rooms';

describe('percentile', () => {
  const hundred = Array.from({ length: 100 }, (_, i) => i + 1);

  it('is the value below which that share of a known list lies', () => {
    expect(percentile(hundred, 0.5)).toBe(51);
    expect(percentile(hundred, 0.99)).toBe(100);
    expect(percentile(hundred, 0)).toBe(1);
    expect(percentile([4, 8, 15, 16, 23, 42], 0.5)).toBe(16);
  });

  it('never reaches past the list, and is 0 of nothing', () => {
    expect(percentile(hundred, 1)).toBe(100);
    expect(percentile([], 0.99)).toBe(0);
  });
});

/** A recorder on a clock of its own, whose GPU finishes each frame as soon as it can. */
function pretendBench(finishes = true) {
  let time = 1000;
  const results: Bench[] = [];
  const recorder = createRecorder({
    now: () => time,
    finished: () => (finishes ? Promise.resolve() : new Promise(() => undefined)),
    done: (result) => results.push(result),
  });
  /** Draws frames this many milliseconds apart, for this many seconds. */
  const draw = async (seconds: number, apart: number | ((frame: number) => number)) => {
    const end = time + seconds * 1000;
    for (let frame = 0; time < end; frame++) {
      time += typeof apart === 'number' ? apart : apart(frame);
      recorder.frame();
      await Promise.resolve();
      await Promise.resolve();
    }
  };
  return { recorder, results, draw };
}

describe('the benchmark', () => {
  it('has a result after a warm-up of 3 s and 10 s of frames, and only one', async () => {
    const { results, draw } = pretendBench();

    await draw(12.9, 10);
    expect(results).toEqual([]);
    await draw(5, 10);

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ median: 10, percentile99: 10, worst: 10, valid: true });
    expect(results[0]?.frames).toBe(1000);
    expect(results[0]?.finishedPerSecond).toBeCloseTo(100, 0);
  });

  it('leaves the frames of the warm-up out', async () => {
    const { results, draw } = pretendBench();

    await draw(3, 100);
    await draw(11, 10);

    expect(results[0]).toMatchObject({ median: 10, worst: 10 });
  });

  // The first frames of a page can take seconds, while shaders are built.
  it('leaves out a slow frame that began in the warm-up and ended after it', async () => {
    const { results, draw } = pretendBench();

    await draw(0.01, 10);
    await draw(0.01, 4000);
    await draw(10, 10);

    expect(results[0]).toMatchObject({ worst: 10 });
  });

  it('gives the median and the 99th percentile of the time between frames', async () => {
    const { results, draw } = pretendBench();

    // One frame in 50 is slow.
    await draw(15, (frame) => (frame % 50 === 49 ? 40 : 10));

    expect(results[0]).toMatchObject({ median: 10, percentile99: 40, worst: 40 });
  });

  it('counts only the frames that the GPU finished', async () => {
    const { results, draw } = pretendBench(false);

    await draw(14, 10);

    expect(results[0]?.finishedPerSecond).toBe(0);
  });

  it('is invalid when the tab was hidden, even before the frames that count', async () => {
    const { recorder, results, draw } = pretendBench();

    await draw(1, 10);
    recorder.hidden();
    await draw(13, 10);

    expect(results[0]?.valid).toBe(false);
  });

  it('says in its line what it measured, and that it does not count', () => {
    const result: Bench = {
      frames: 1200,
      median: 8.3,
      percentile99: 9.4,
      worst: 12,
      finishedPerSecond: 119.8,
      lagPercentile99: 14,
      valid: true,
    };

    expect(lineOf(result)).toBe(
      'median 8.3 ms, 99th percentile 9.4 ms, worst 12 ms; GPU finished 119.8 frames a second, ' +
        '99th percentile 14 ms after they were sent',
    );
    expect(lineOf({ ...result, valid: false })).toMatch(/^INVALID: the tab was hidden/);
  });
});

describe('the walk of the benchmark', () => {
  it('takes the Warrior round a square and back to where he started', () => {
    const room = withoutBrains(entry(ROOMS, 'duel'));
    const sim = createFight(room, 1, new FakeWorld(boxesOf(room, PIECES, BURNABLES)));
    const start = { ...(sim.characters[0]?.position ?? { x: 0, y: 0, z: 0 }) };
    const far = { x: 0, z: 0 };

    for (let tick = 0; tick < 360; tick++) {
      const command = walkAt(0, sim.tick);
      step(sim, command ? [command] : []);
      const at = sim.characters[0]?.position ?? start;
      far.x = Math.max(far.x, Math.abs(at.x - start.x));
      far.z = Math.max(far.z, Math.abs(at.z - start.z));
    }

    expect(far.x).toBeGreaterThan(3);
    expect(far.z).toBeGreaterThan(3);
    expect(sim.characters[0]?.position.x).toBeCloseTo(start.x, 0);
    expect(sim.characters[0]?.position.z).toBeCloseTo(start.z, 0);
  });
});
