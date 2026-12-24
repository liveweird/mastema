import { describe, expect, it } from 'vitest';

import { PALETTE_SIZE, paintPalette } from '../src/render/characters/palette';

const { width, height } = PALETTE_SIZE;
const plate = {
  what: 'plate',
  column: 3,
  row: 1,
  top: [1, 0.5, 0] as [number, number, number],
  bottom: [0, 0.5, 1] as [number, number, number],
};

describe('the palette of a model', () => {
  const pixels = paintPalette([plate]);
  /** The pixel at a share of the width and the height, from the top left. */
  const at = (u: number, v: number): number[] => {
    const start = (Math.floor(v * height) * width + Math.floor(u * width)) * 4;
    return [...pixels.subarray(start, start + 4)];
  };

  it('shades a field from its top to its bottom', () => {
    expect(at(3 / 8, 1 / 4)).toEqual([255, 128, 0, 255]);
    expect(at(3.99 / 8, 1.99 / 4)).toEqual([0, 128, 255, 255]);
    expect(at(3.5 / 8, 1.5 / 4)[0]).toBeCloseTo(127, -1);
  });

  it('leaves the fields beside it alone', () => {
    for (const [u, v] of [
      [2.99, 1.5],
      [4, 1.5],
      [3.5, 0.99],
      [3.5, 2],
    ] as const) {
      expect(at(u / 8, v / 4)).toEqual([255, 255, 255, 255]);
    }
  });
});
