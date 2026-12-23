import { describe, expect, it } from 'vitest';

import { secondsToTicks, TICKS_PER_SECOND } from '../src';

describe('simulation time', () => {
  it('runs at 60 ticks a second', () => {
    expect(TICKS_PER_SECOND).toBe(60);
    expect(secondsToTicks(1)).toBe(60);
  });

  it('turns the seconds that content states into whole ticks', () => {
    expect(secondsToTicks(0)).toBe(0);
    expect(secondsToTicks(0.25)).toBe(15);
    expect(secondsToTicks(0.2)).toBe(12);
  });

  it('rounds to the nearest tick', () => {
    expect(secondsToTicks(0.008)).toBe(0);
    expect(secondsToTicks(0.01)).toBe(1);
  });
});
