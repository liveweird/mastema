import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createRng, type Rng } from '../src/rng';
import { RUNS, seeds } from './fixtures';

function take(rng: Rng, count: number): number[] {
  return Array.from({ length: count }, () => rng.next());
}

describe('the seeded generator', () => {
  it('gives the same sequence for the same seed', async () => {
    await fc.assert(
      fc.property(seeds, (seed) => {
        expect(take(createRng(seed), 50)).toEqual(take(createRng(seed), 50));
      }),
      RUNS,
    );
  });

  it('gives another sequence for another seed', () => {
    expect(take(createRng(1), 10)).not.toEqual(take(createRng(2), 10));
  });

  it('stays from 0 up to but not including 1', async () => {
    await fc.assert(
      fc.property(seeds, (seed) => {
        for (const value of take(createRng(seed), 100)) {
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThan(1);
        }
      }),
      RUNS,
    );
  });

  it('continues the same sequence from a saved state', async () => {
    await fc.assert(
      fc.property(seeds, fc.nat(200), seeds, (seed, used, otherSeed) => {
        const rng = createRng(seed);
        take(rng, used);
        const saved = rng.state();
        const next = take(rng, 50);

        const other = createRng(otherSeed);
        other.restore(saved);

        expect(take(other, 50)).toEqual(next);
      }),
      RUNS,
    );
  });
});
