import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { cosDegrees, sinDegrees } from '../src/angles';
import { between, RUNS } from './fixtures';

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** The larger of the two errors. */
const error = (degrees: number) =>
  Math.max(
    Math.abs(sinDegrees(degrees) - Math.sin(radians(degrees))),
    Math.abs(cosDegrees(degrees) - Math.cos(radians(degrees))),
  );

describe('the sine and cosine of an angle in degrees', () => {
  it('agree with those of Math to 1e-9 round the whole circle', () => {
    let worst = 0;
    for (let step = -36_000; step <= 72_000; step += 1) worst = Math.max(worst, error(step / 100));

    expect(worst).toBeLessThan(1e-9);
  });

  it('agree with them between and beyond those steps', async () => {
    await fc.assert(
      fc.property(between(-3600, 3600), (degrees) => {
        expect(error(degrees)).toBeLessThan(1e-9);
      }),
      { ...RUNS, numRuns: 2000 },
    );
  });

  it('are exact at the quarters', () => {
    const quarters = [0, 90, 180, 270, 360];

    expect(quarters.map(cosDegrees)).toEqual([1, 0, -1, 0, 1]);
    expect(quarters.map((degrees) => sinDegrees(degrees))).toEqual([0, 1, 0, -1, 0]);
  });
});
