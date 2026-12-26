// What holds a body up where a move takes it: its ground, the rim of what it left, or nothing.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type Box, CLEARANCE, type Footing, footingAt, STEP } from '../src';
import { FakeWorld } from '../src/testing/fake-world';
import { between, RUNS } from './fixtures';
import { slab } from './walks';

const RADIUS = 0.4;

/** What `footingAt` says of the place, and the height that it writes. */
function at(boxes: readonly Box[], x: number, y: number, z = 0): [Footing, number] {
  const out = { y: Number.NaN };
  const footing = footingAt(new FakeWorld(boxes), RADIUS, { x, z }, y, out);
  return [footing, out.y];
}

/** A floor that ends at x = 0. */
const ledge = (top: number): Box => slab(-5, 0, -5, 5, top);

describe('the footing of a body', () => {
  it('is the ground under its middle, at its height', () => {
    expect(at([ledge(0)], -1, 0)).toEqual(['ground', 0]);
    // A step up, and a step down.
    expect(at([ledge(0.25)], -1, 0)).toEqual(['ground', 0.25]);
    expect(at([ledge(-0.25)], -1, 0)).toEqual(['ground', -0.25]);
  });

  // 6 + 0.3 is a hair over 6.3 in binary, or under it: at every height the step is a step.
  it.each([0, 3, 6, 9, -2, 0.6])(
    'counts a step of exactly 0.3 m as a step from a floor at %s m, up and down',
    (floor) => {
      const higher = Math.round((floor + STEP) * 1000) / 1000;

      const boxes = [slab(-5, 5, -5, 5, floor), ledge(higher)];
      // A top is the sum of a centre and half a size, which may be a bit off the decimal.
      const near = (value: number): number => expect.closeTo(value, 12) as number;

      expect(at(boxes, -1, floor)).toEqual(['ground', near(higher)]);
      expect(at(boxes, 1, higher)).toEqual(['ground', near(floor)]);
    },
  );

  it('is no ground that is a hair more than a step below', () => {
    const floor = slab(-5, 5, -5, 5, 0);

    expect(at([floor], 1, STEP + 1e-8)).toEqual(['drop', STEP + 1e-8]);
    expect(at([floor], 1, STEP)).toEqual(['ground', 0]);
  });

  it('can walk down wherever it could climb', async () => {
    const height = fc.integer({ min: -500, max: 1000 }).map((hundredths) => hundredths / 100);
    const rise = fc.oneof(
      // A decimal about the step itself, which rounding may put on either side of it.
      fc.integer({ min: 28, max: 32 }).map((hundredths) => hundredths / 100),
      between(0, 1),
    );
    await fc.assert(
      fc.property(height, rise, (floor, up) => {
        const higher = Math.round((floor + up) * 100) / 100;
        const low = slab(-5, 5, -5, 5, floor);
        const high = ledge(higher);
        const boxes = [low, high];
        // As the world reads a top, which may be a bit off the decimal.
        const top = high.centre.y + high.size.y / 2;
        const [, climbed] = at(boxes, -1, low.centre.y + low.size.y / 2);
        const [down] = at(boxes, 1, top);

        expect(climbed === top).toBe(down === 'ground');
      }),
      { ...RUNS, numRuns: 1000 },
    );
  });

  it('hangs on the rim while something within a step lies under its disc, at the height it had', () => {
    const boxes = [ledge(1), slab(-5, 5, -5, 5, -2)];

    expect(at(boxes, 0.01, 1)).toEqual(['hang', 1]);
    // The disc is the one that the movement sweeps: the radius and the clearance.
    expect(at(boxes, RADIUS + CLEARANCE, 1)).toEqual(['hang', 1]);
    expect(at(boxes, RADIUS + CLEARANCE + 1e-6, 1)).toEqual(['drop', 1]);
  });

  it('is nothing where nothing within a step is under the disc, however near what is below', () => {
    expect(at([ledge(1), slab(-5, 5, -5, 5, 0.5)], 2, 1)).toEqual(['drop', 1]);
    expect(at([], 0, 0)).toEqual(['drop', 0]);
  });
});
