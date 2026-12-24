// How a tongue of a flame stands on a tick. `flame-view.ts` draws it. It goes by the ticks and a
// seed alone, so that the same tick always gives the same picture. No engine here.
import type { Tongue } from '../scene/light-looks';

/** A tongue as it stands now, in metres from its light. */
export interface FlameShown {
  /** The height of its foot. */
  foot: number;
  width: number;
  height: number;
  /** How far to the right of the picture its tip is blown. */
  lean: number;
  /** How far the turmoil in it has risen, in cells of the noise. It begins anew after `CELLS`. */
  rise: number;
}

/** The noise of the shader repeats after so many cells. */
export const CELLS = 256;

/** How fast the turmoil rises, in metres a second, in a tongue 1 m high. A low one is slower. */
const RISE = 2.6;

/**
 * Writes into `out` how a tongue stands after so many seconds. `stretch` is its height as a share of
 * its plain height (`flameStretch`), `seed` keeps it out of step with the others.
 */
export function flameAt(
  { at, width, height }: Tongue,
  stretch: number,
  seconds: number,
  seed: number,
  out: FlameShown,
): FlameShown {
  out.foot = at.y - height / 2;
  out.width = width;
  out.height = height * stretch;
  // A small flame trembles faster than a large one.
  const haste = 1 / Math.sqrt(height);
  const sway =
    0.6 * Math.sin(seconds * 2.3 * haste + seed * 1.7) +
    0.4 * Math.sin(seconds * 5.1 * haste + seed * 4.1);
  out.lean = 0.8 * width * sway;
  // One cell of the noise is as wide as the tongue, more or less.
  out.rise = ((seconds * RISE * Math.sqrt(height)) / width + seed * 7.3) % CELLS;
  return out;
}
