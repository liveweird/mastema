// The colours of a model. The files come with a small palette for a texture: fields of one colour,
// each shaded from top to bottom. A look gives every field its own. No engine here, so that tests run
// it in Node.
import type { Field } from '@mastema/contracts';

const COLUMNS = 8;
const ROWS = 4;
/** The pixels of one field. A model's points lie well inside a field, so few are enough. */
const WIDTH = 8;
const HEIGHT = 32;

export const PALETTE_SIZE = { width: COLUMNS * WIDTH, height: ROWS * HEIGHT };

/** The pixels of a palette, row by row from the top, as red, green, blue and opacity. */
export function paintPalette(fields: readonly Field[]): Uint8Array {
  const { width, height } = PALETTE_SIZE;
  const pixels = new Uint8Array(width * height * 4).fill(255);
  for (const { column, row, top, bottom } of fields) {
    for (let y = 0; y < HEIGHT; y++) {
      const down = y / (HEIGHT - 1);
      const colour = top.map((from, i) =>
        Math.round((from + ((bottom[i] ?? from) - from) * down) * 255),
      );
      for (let x = 0; x < WIDTH; x++) {
        pixels.set(colour, ((row * HEIGHT + y) * width + column * WIDTH + x) * 4);
      }
    }
  }
  return pixels;
}
