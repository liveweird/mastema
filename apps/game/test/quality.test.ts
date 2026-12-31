import { describe, expect, it } from 'vitest';

import { type Switch, SWITCHES } from '../src/debug/picture';
import { QUALITY } from '../src/render/quality';

/** What the rules of play or fairness need of the picture, and the savings that change none of it. */
const NEVER_LEFT_OUT: readonly Switch[] = [
  'shadows',
  'cone',
  'cut',
  'far',
  'fade',
  'blind',
  'arrows',
  'aim',
  'noticed',
  'tired',
  // It tells what will catch next.
  'char',
  'merged',
  'skipped',
  'instanced',
];

describe('the qualities', () => {
  it('leave nothing out of high, and keep its shadow texture', () => {
    expect(QUALITY.high).toEqual({ off: [], atlas: null });
  });

  it.each(Object.entries(QUALITY))('%s leaves out only switches that there are', (_name, one) => {
    expect(SWITCHES).toEqual(expect.arrayContaining([...one.off]));
    expect(new Set(one.off).size).toBe(one.off.length);
  });

  it.each(Object.entries(QUALITY))('%s keeps what play and fairness need', (_name, one) => {
    expect(one.off.filter((name) => NEVER_LEFT_OUT.includes(name))).toEqual([]);
  });

  it('leave out of low all that they leave out of medium', () => {
    expect(QUALITY.low.off).toEqual(expect.arrayContaining([...QUALITY.medium.off]));
    expect(QUALITY.low.atlas).toBeLessThanOrEqual(QUALITY.medium.atlas ?? Number.NaN);
  });
});
