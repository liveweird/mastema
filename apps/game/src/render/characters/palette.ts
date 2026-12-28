// The colours of a model, and what each surface is made of. The files come with a small palette for a
// texture: fields of one colour, each shaded from top to bottom. A look gives every field its own. No
// engine here, so that tests run it in Node.
import type { Field } from '@mastema/contracts';

const COLUMNS = 8;
const ROWS = 4;
/** The pixels of one field. A model's points lie well inside a field, so few are enough. */
const WIDTH = 8;
const HEIGHT = 32;

export const PALETTE_SIZE = { width: COLUMNS * WIDTH, height: ROWS * HEIGHT };

type Pixel = readonly [number, number, number];

/** Paints each field from its top to its bottom. What belongs to no field stays white. */
function paint(fields: readonly Field[], at: (field: Field, down: number) => Pixel): Uint8Array {
  const { width, height } = PALETTE_SIZE;
  const pixels = new Uint8Array(width * height * 4).fill(255);
  for (const field of fields) {
    for (let y = 0; y < HEIGHT; y++) {
      const pixel = at(field, y / (HEIGHT - 1)).map((value) => Math.round(value * 255));
      for (let x = 0; x < WIDTH; x++) {
        pixels.set(pixel, ((field.row * HEIGHT + y) * width + field.column * WIDTH + x) * 4);
      }
    }
  }
  return pixels;
}

/** The pixels of the colours, row by row from the top, as red, green, blue and opacity. */
export function paintPalette(fields: readonly Field[]): Uint8Array {
  return paint(fields, ({ top, bottom }, down) => {
    const mix = (i: 0 | 1 | 2): number => top[i] + (bottom[i] - top[i]) * down;
    return [mix(0), mix(1), mix(2)];
  });
}

/** The most that a colour glows by, as a share of white light: that of a dull skin. */
const GLOWS_AT_MOST = 0.1;

/**
 * Dulls colours, in place, to those that a figure glows in: its own, but none brighter than a dull
 * one. So what is pale in the light, such as a blade, does not shine in the dark.
 */
export function dull<Pixels extends Uint8Array | Uint8ClampedArray>(pixels: Pixels): Pixels {
  for (let i = 0; i < pixels.length; i += 4) {
    const [r = 0, g = 0, b = 0] = pixels.subarray(i, i + 3);
    // Near enough to the curve of the screen.
    const light = 0.2126 * (r / 255) ** 2.2 + 0.7152 * (g / 255) ** 2.2 + 0.0722 * (b / 255) ** 2.2;
    const share = Math.min(1, (GLOWS_AT_MOST / Math.max(light, 1e-6)) ** (1 / 2.2));
    pixels.set([Math.round(r * share), Math.round(g * share), Math.round(b * share)], i);
  }
  return pixels;
}

/** The colours of the fields as they glow. */
export const paintGlow = (fields: readonly Field[]): Uint8Array => dull(paintPalette(fields));

/** The same for the surfaces: how smooth each is in green, and how much of a metal in blue. */
export function paintSurfaces(fields: readonly Field[]): Uint8Array {
  return paint(fields, ({ metal, rough }) => [1, 1 - rough, metal]);
}

/** Where the engine finds a field in the palette, `down` of the way from its top, as u and v. */
export function fieldAt({ column, row }: Field, down: number): [number, number] {
  // Well inside, or the fields beside it would show.
  const within = 0.06 + 0.88 * down;
  return [(column + 0.5) / COLUMNS, (row + within) / ROWS];
}
