import { describe, expect, it } from 'vitest';

import { automaticSize, LARGEST } from '../src/resolution';

/** A screen of so many device pixels, and what the game draws on it. */
const SCREENS: readonly (readonly [string, number, number, number, number])[] = [
  ['720p', 1280, 720, 1280, 720],
  ['1080p', 1920, 1080, 1920, 1080],
  ['1440p', 2560, 1440, 2560, 1440],
  ['4K', 3840, 2160, 2560, 1440],
  ['a Retina laptop', 3024, 1964, 2560, 1440],
  ['a smaller Retina laptop', 2880, 1800, 2560, 1440],
  ['16:10', 1920, 1200, 1920, 1080],
  ['an ultrawide', 3440, 1440, 2560, 1440],
  ['a wide screen that is low', 2560, 1080, 1920, 1080],
  ['a small laptop', 1366, 768, 1360, 765],
  ['one that a scale of 1.5 left a hair off', 2560.5, 1440, 2560, 1440],
  ['one smaller than the least', 1024, 600, 1280, 720],
  ['a tall one', 1080, 1920, 1280, 720],
  ['a tall and wide one', 2160, 3840, 2160, 1215],
];

describe('the automatic resolution', () => {
  it.each(SCREENS)('on %s of %i by %i is %i by %i', (_what, width, height, wide, high) => {
    expect(automaticSize({ width, height })).toEqual({ width: wide, height: high });
  });

  // How much of the room one sees must not depend on the screen.
  it.each(SCREENS)('keeps the shape of the picture on %s', (_what, width, height) => {
    const size = automaticSize({ width, height });

    expect(size.width / size.height).toBeCloseTo(LARGEST.width / LARGEST.height, 12);
  });
});
