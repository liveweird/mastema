import { describe, expect, it } from 'vitest';

import { createRng } from '../src';

function first(seed: number, count = 8): number[] {
  const rng = createRng(seed);
  return Array.from({ length: count }, () => rng.next());
}

describe('the chance of the generator', () => {
  // A layout must stay as it is when the simulation's generator is touched, so these are written out.
  it('gives these numbers for seed 1', () => {
    expect(first(1, 3)).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
  });

  it('gives the same numbers for the same seed, and others for another', () => {
    expect(first(7)).toEqual(first(7));
    expect(first(7)).not.toEqual(first(8));
  });

  it('counts only the low 32 bits of a seed', () => {
    expect(first(4294967296 + 5)).toEqual(first(5));
  });

  it('stays from 0 up to but not including 1', () => {
    const numbers = first(3, 10_000);

    expect(Math.min(...numbers)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...numbers)).toBeLessThan(1);
  });
});
