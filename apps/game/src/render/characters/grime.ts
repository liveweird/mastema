// The dirt and wear on the characters: a small texture that repeats, made from a fixed seed. The
// palette gives a surface one flat colour, which looks like plastic. No engine here, so that tests
// run it in Node.

/** The side of the texture, in pixels. */
export const GRIME_SIZE = 256;

/** How many patches lie along a side, and how much each layer counts. */
const LAYERS = [
  [4, 0.38],
  [9, 0.26],
  [23, 0.2],
  [61, 0.16],
] as const;

/** A number from 0 to 1 that depends only on these three. */
function chance(x: number, y: number, layer: number): number {
  let hash =
    Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca77) ^ Math.imul(layer, 0xc2b2ae3d);
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  hash = Math.imul(hash ^ (hash >>> 12), 0x297a2d39);
  return ((hash ^ (hash >>> 15)) >>> 0) / 0xffffffff;
}

/** Smooth patches, so many along a side, that meet at the edges. */
function patches(u: number, v: number, count: number, layer: number): number {
  const [x, y] = [u * count, v * count];
  const [left, top] = [Math.floor(x), Math.floor(y)];
  const ease = (t: number): number => t * t * (3 - 2 * t);
  const [across, down] = [ease(x - left), ease(y - top)];
  const at = (i: number, j: number): number => chance((left + i) % count, (top + j) % count, layer);
  const above = at(0, 0) + (at(1, 0) - at(0, 0)) * across;
  const below = at(0, 1) + (at(1, 1) - at(0, 1)) * across;
  return above + (below - above) * down;
}

/** How high the surface is at each pixel, from 0 to 1. */
function heights(): Float32Array {
  const out = new Float32Array(GRIME_SIZE * GRIME_SIZE);
  for (let y = 0; y < GRIME_SIZE; y++) {
    for (let x = 0; x < GRIME_SIZE; x++) {
      out[y * GRIME_SIZE + x] = LAYERS.reduce(
        (sum, [count, share], layer) =>
          sum + share * patches(x / GRIME_SIZE, y / GRIME_SIZE, count, layer),
        0,
      );
    }
  }
  return out;
}

/** Dirt darkens what is low, down to this, and is as brown as this. */
const DIRTIEST = [0.42, 0.37, 0.32] as const;
/** How steep the bumps are. */
const STEEP = 6;

export interface Grime {
  /** What a colour is multiplied by, as red, green, blue and opacity. */
  readonly colour: Uint8Array;
  /** Which way the surface faces, as the engine reads it. */
  readonly normal: Uint8Array;
}

export function paintGrime(): Grime {
  const height = heights();
  const colour = new Uint8Array(height.length * 4).fill(255);
  const normal = new Uint8Array(height.length * 4).fill(255);
  const at = (x: number, y: number): number =>
    height[((y + GRIME_SIZE) % GRIME_SIZE) * GRIME_SIZE + ((x + GRIME_SIZE) % GRIME_SIZE)] ?? 0;
  for (let y = 0; y < GRIME_SIZE; y++) {
    for (let x = 0; x < GRIME_SIZE; x++) {
      const pixel = (y * GRIME_SIZE + x) * 4;
      const clean = Math.min(1, Math.max(0, (at(x, y) - 0.3) / 0.35));
      colour.set(
        DIRTIEST.map((dirt) => Math.round((dirt + (1 - dirt) * clean) * 255)),
        pixel,
      );
      const dx = (at(x - 1, y) - at(x + 1, y)) * STEEP;
      const dy = (at(x, y - 1) - at(x, y + 1)) * STEEP;
      const length = Math.hypot(dx, dy, 1);
      normal.set(
        [dx, dy, 1].map((part) => Math.round((part / length / 2 + 0.5) * 255)),
        pixel,
      );
    }
  }
  return { colour, normal };
}
