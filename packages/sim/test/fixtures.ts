import type { LightSource } from '@mastema/contracts';
import * as fc from 'fast-check';

import type { LightPlacement, Point } from '../src';

export const RUNS = { seed: 319, numRuns: 100 };

/** A torch with the values in content/, steady unless a test asks for flicker. */
export function source(overrides: Partial<LightSource> = {}): LightSource {
  return {
    id: 'torch',
    colour: [1, 0.55, 0.22],
    brightness: 1,
    reach: 10,
    flicker: { amount: 0, perSecond: 0 },
    canBePutOut: true,
    castsShadows: true,
    ...overrides,
  };
}

export const flickering = source({ flicker: { amount: 0.23, perSecond: 1.75 } });

export const seeds = fc.integer({ min: 0, max: 0xffffffff });

/**
 * A number spread evenly over the range, with the ends turning up often. Not `fc.double`: it is even
 * over bit patterns, so nearly all its values are next to 0 and most lights would give no light.
 */
export function between(min: number, max: number) {
  const steps = 1_000_000;
  return fc.oneof(
    { weight: 1, arbitrary: fc.constantFrom(min, max) },
    {
      weight: 9,
      arbitrary: fc.nat(steps).map((step) => min + ((max - min) * step) / steps),
    },
  );
}

/** Points in a space the size of a room, so that lights often reach them. */
export const points: fc.Arbitrary<Point> = fc.record({
  x: between(-8, 8),
  y: between(-8, 8),
  z: between(-8, 8),
});

export const placements: fc.Arbitrary<LightPlacement> = fc.record({
  source: fc
    .record({
      brightness: between(0, 3),
      reach: between(0.1, 30),
      amount: between(0, 1),
      perSecond: between(0, 40),
    })
    .map(({ brightness, reach, amount, perSecond }) =>
      source({ brightness, reach, flicker: { amount, perSecond } }),
    ),
  position: points,
  lit: fc.boolean(),
});
