import { describe, expect, it } from 'vitest';

import {
  dull as dulled,
  fieldAt,
  paintGlow,
  PALETTE_SIZE,
  paintPalette,
  paintSurfaces,
} from '../src/render/characters/palette';

const { width, height } = PALETTE_SIZE;
const plate = {
  what: 'plate',
  column: 3,
  row: 1,
  top: [1, 0.5, 0] as [number, number, number],
  bottom: [0, 0.5, 1] as [number, number, number],
  metal: 0.6,
  rough: 0.25,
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

describe('the glow of a model', () => {
  const dull: typeof plate = { ...plate, top: [0.2, 0.1, 0.1], bottom: [0.1, 0.05, 0.05] };
  const pale: typeof plate = { ...plate, top: [0.9, 0.9, 1], bottom: [0.8, 0.8, 0.9] };
  const at = (field: typeof plate): number[] => {
    const [u, v] = fieldAt(field, 0);
    const start = (Math.floor(v * height) * width + Math.floor(u * width)) * 4;
    return [...paintGlow([field]).subarray(start, start + 3)];
  };

  it('is that of a dull colour, and no brighter for a pale one', () => {
    expect(at(dull)).toEqual([...paintPalette([dull]).subarray(...pixelsOf(dull))]);
    expect(Math.max(...at(pale))).toBeLessThan(100);
    expect(Math.min(...at(pale))).toBeGreaterThan(75);
  });

  it('dulls the colours of a picture that a file brings just so', () => {
    const picture = new Uint8Array([51, 26, 26, 255, 230, 230, 255, 255]);

    expect(dulled(picture)).toBe(picture);
    expect([...picture.subarray(0, 4)]).toEqual([51, 26, 26, 255]);
    expect([...picture.subarray(4, 7)]).toEqual(at(pale));
    expect(picture[7]).toBe(255);
  });
});

/** Where the bytes of the top of a field are. */
function pixelsOf(field: typeof plate): [number, number] {
  const [u, v] = fieldAt(field, 0);
  const start = (Math.floor(v * height) * width + Math.floor(u * width)) * 4;
  return [start, start + 3];
}

describe('the surfaces of a model', () => {
  const pixels = paintSurfaces([plate]);
  const at = (u: number, v: number): number[] => {
    const start = (Math.floor(v * height) * width + Math.floor(u * width)) * 4;
    return [...pixels.subarray(start, start + 4)];
  };

  it('are as smooth and as metal as the field says, all over it', () => {
    for (const down of [0, 0.5, 1]) {
      expect(at(...fieldAt(plate, down)).slice(1, 3)).toEqual([191, 153]);
    }
  });
});

describe('the place of a field', () => {
  it('has the colour of its top, and further down that of its bottom', () => {
    const pixels = paintPalette([plate]);
    const red = (down: number): number => {
      const [u, v] = fieldAt(plate, down);
      return pixels[(Math.floor(v * height) * width + Math.floor(u * width)) * 4] ?? 0;
    };
    expect(red(0)).toBeGreaterThan(230);
    expect(red(1)).toBeLessThan(25);
  });
});
