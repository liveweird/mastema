// The colours of the spider, painted by code: a dark warm brown with a pale, broken marking on the
// abdomen, pale bands at the joints of the legs, amber fangs and bristles that are paler at their
// tips than at their roots. The same bytes every time.

import sharp from 'sharp';

import { dull } from '../../../apps/game/src/render/characters/palette.ts';
import { ABDOMEN_LINE, ATLAS } from './mesh.mjs';

const SIZE = 1024;

function hash(x, y, seed) {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul((y | 0) + seed, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** Smooth noise from 0 to 1, `per` changes in one unit. */
function noise(x, y, per, seed) {
  const [px, py] = [x * per, y * per];
  const [ix, iy] = [Math.floor(px), Math.floor(py)];
  const ease = (t) => t * t * (3 - 2 * t);
  const [fx, fy] = [ease(px - ix), ease(py - iy)];
  const top = hash(ix, iy, seed) * (1 - fx) + hash(ix + 1, iy, seed) * fx;
  const low = hash(ix, iy + 1, seed) * (1 - fx) + hash(ix + 1, iy + 1, seed) * fx;
  return top * (1 - fy) + low * fy;
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * Math.min(1, Math.max(0, t)));
const within = (v, from, to, soft) =>
  Math.min(1, Math.max(0, (v - from) / soft)) * Math.min(1, Math.max(0, (to - v) / soft));

const HIDE = [40, 31, 27];
const WARM = [70, 49, 36];
const DARK = [24, 18, 16];
const PALE = [180, 160, 124];
const OCHRE = [112, 86, 60];

/** The abdomen: `round` is 0.5 on its back, `t` goes from the waist to the rear. */
function abdomen(round, t) {
  // Metres over the skin, from the midline to the left and from the waist back.
  const s = (round - 0.5) * 2 * Math.PI * 0.18;
  const z = t * -(ABDOMEN_LINE.at(-1)[0] - ABDOMEN_LINE[0][0]);
  const grain = noise(s, z, 90, 3);
  const cloud = noise(s, z, 22, 5);
  let colour = mix(HIDE, DARK, (cloud - 0.35) * 2.2);
  colour = mix(colour, WARM, within(Math.abs(s), 0.13, 0.27, 0.06) * (0.4 + cloud));
  // The dark field down the middle that the marking stands on.
  colour = mix(colour, DARK, within(Math.abs(s), -0.2, 0.16, 0.05) * within(z, 0.02, 0.52, 0.05) * 0.85);
  const sw = s + (noise(s, z, 45, 11) - 0.5) * 0.026;
  const zw = z + (noise(s, z, 45, 13) - 0.5) * 0.026;
  const side = Math.abs(sw);
  let mark = 0;
  // Two blotches behind the waist.
  mark = Math.max(mark, 1 - Math.hypot((side - 0.05) / 0.032, (zw - 0.12) / 0.06));
  // A broken spine down the middle.
  if (noise(0, zw, 30, 17) > 0.38) mark = Math.max(mark, within(side, -0.1, 0.016, 0.008) * within(zw, 0.07, 0.43, 0.02));
  // Chevrons that fall back and grow small towards the rear.
  for (let k = 0; k < 3; k++) {
    const apex = 0.19 + k * 0.095;
    const line = apex + side * 0.75;
    const thick = 0.027 - k * 0.004;
    const span = 0.135 - k * 0.022;
    const here = within(zw - line, -thick, thick, 0.008) * within(side, -0.1, span, 0.015);
    // Broken, never a whole stripe.
    const gap = noise(sw, zw, 24, 23 + k) < 0.3 ? 0.15 : 1;
    mark = Math.max(mark, here * gap);
  }
  // Small pale spots to the rear and the sides.
  if (noise(s, z, 48, 29) > 0.86 && z > 0.42 && side < 0.12) mark = Math.max(mark, 0.4);
  colour = mix(colour, mix(PALE, OCHRE, noise(s, z, 35, 31)), Math.min(1, mark * 2.2));
  return mix(colour, grain > 0.5 ? [255, 235, 205] : [0, 0, 0], Math.abs(grain - 0.5) * 0.22);
}

/** The carapace: `t` goes from its back to its face. */
function carapace(round, t) {
  const angle = (round - 0.5) * 2 * Math.PI;
  const s = angle * 0.12;
  const z = t * 0.4;
  let colour = mix(HIDE, DARK, (noise(s, z, 30, 41) - 0.4) * 2);
  // A paler, warmer margin that edges it from above, and a line down the middle.
  colour = mix(colour, OCHRE, within(Math.abs(angle), 0.95, 1.6, 0.25) * (0.35 + noise(s, z, 50, 43)));
  colour = mix(colour, OCHRE, within(Math.abs(s), -0.1, 0.012, 0.01) * within(z, 0.03, 0.3, 0.03) * 0.75);
  // Grooves that spread from the pit behind the middle.
  const from = Math.atan2(s, z - 0.14);
  const ray = Math.abs(Math.sin(from * 5));
  const near = Math.hypot(s, z - 0.14);
  colour = mix(colour, DARK, within(ray, -1, 0.22, 0.1) * within(near, 0.03, 0.17, 0.02));
  colour = mix(colour, DARK, 1 - near / 0.022);
  // The field of the eyes is black.
  colour = mix(colour, [10, 8, 8], within(t, 0.72, 1.1, 0.04) * within(Math.abs(angle), -1, 1.3, 0.2));
  const grain = noise(s, z, 110, 47);
  return mix(colour, grain > 0.5 ? [235, 205, 170] : [0, 0, 0], Math.abs(grain - 0.5) * 0.25);
}

/** A part of a leg: `t` along it, `round` 0.5 on top. The pale bands are at the joints. */
function legPart(t, round, bands, seed) {
  const angle = (round - 0.5) * 2 * Math.PI;
  const s = angle * 0.04;
  const z = t * 0.43;
  let colour = mix(HIDE, DARK, (noise(s, z, 34, seed) - 0.42) * 2);
  colour = mix(colour, WARM, within(Math.abs(angle), 0.15, 0.75, 0.15) * 0.8);
  const ragged = t + (noise(s, z, 80, seed + 1) - 0.5) * 0.07;
  for (const [from, to, strength] of bands) {
    colour = mix(colour, mix(PALE, OCHRE, noise(s, z, 50, seed + 2)), within(ragged, from, to, 0.025) * strength);
  }
  const grain = noise(s, z, 130, seed + 3);
  return mix(colour, grain > 0.5 ? [230, 200, 165] : [0, 0, 0], Math.abs(grain - 0.5) * 0.3);
}

const PAINT = {
  abdomen,
  carapace,
  femur: (u, v) => legPart(u, v, [[0.82, 0.95, 0.45]], 51),
  tibia: (u, v) => legPart(u, v, [[0.05, 0.16, 0.4]], 61),
  tarsus: (u, v) => legPart(u, v, [[0.07, 0.18, 0.25]], 71),
  fang: (u, v) => {
    const colour = mix([26, 12, 9], [120, 62, 30], (u - 0.25) * 2.4);
    return mix(colour, [204, 170, 112], (u - 0.72) * 3.6 + (noise(u, v, 30, 81) - 0.5) * 0.3);
  },
  // `u` picks the bristle's shade, `v` goes from its root to its tip.
  bristle: (u, v) => mix(mix([32, 25, 22], [64, 46, 35], u), mix([74, 57, 44], [142, 114, 86], u), v * v),
  jaw: (u, v) => mix([46, 27, 22], [24, 17, 16], (noise(u, v, 12, 91) - 0.3) * 2),
  under: (u, v) => mix([52, 36, 28], [30, 22, 18], (noise(u, v, 14, 93) - 0.3) * 2),
};

/** The picture of the colours, and the dulled one that it gives off in the dark. */
export async function paintTextures() {
  const pixels = Buffer.alloc(SIZE * SIZE * 4, 255);
  for (const [name, [left, top, right, bottom]] of Object.entries(ATLAS)) {
    const [x0, y0, x1, y1] = [left, top, right, bottom].map((v) => Math.round(v * SIZE));
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const colour = PAINT[name]((x - x0 + 0.5) / (x1 - x0), (y - y0 + 0.5) / (y1 - y0));
        const at = (y * SIZE + x) * 4;
        for (let i = 0; i < 3; i++) pixels[at + i] = Math.round(Math.min(255, Math.max(0, colour[i])));
      }
    }
  }
  const raw = { raw: { width: SIZE, height: SIZE, channels: 4 } };
  const colour = await sharp(pixels, raw).removeAlpha().webp({ quality: 88, effort: 6 }).toBuffer();
  const small = await sharp(pixels, raw).resize(256, 256).raw().toBuffer();
  const glow = await sharp(dull(small), { raw: { width: 256, height: 256, channels: 4 } })
    .removeAlpha()
    .webp({ quality: 82, effort: 6 })
    .toBuffer();
  return { colour, glow };
}
