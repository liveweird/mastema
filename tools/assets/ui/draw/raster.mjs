// What every picture is drawn with: chance, noise, and arithmetic on grids of pixels.
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

import sharp from 'sharp';

/** A generator of numbers from 0 to 1: the same seed gives the same ones. */
export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hash = (x, y, s) => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const ease = (t) => t * t * (3 - 2 * t);

/** Smooth noise from 0 to 1. */
export function value(x, y, s = 0) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const u = ease(x - x0);
  const v = ease(y - y0);
  const a = hash(x0, y0, s);
  const b = hash(x0 + 1, y0, s);
  const c = hash(x0, y0 + 1, s);
  const d = hash(x0 + 1, y0 + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** The same with finer noise laid over it, `octaves` times. */
export function fbm(x, y, s = 0, octaves = 4) {
  let sum = 0;
  let size = 0.5;
  let all = 0;
  for (let i = 0; i < octaves; i++) {
    sum += size * value(x * 2 ** i, y * 2 ** i, s + i * 17);
    all += size;
    size *= 0.5;
  }
  return sum / all;
}

/** How far it is to the nearest point of a jittered grid. */
export function nearest(x, y, s = 0) {
  let first = 9;
  for (let cy = Math.floor(y) - 1; cy <= Math.floor(y) + 1; cy++)
    for (let cx = Math.floor(x) - 1; cx <= Math.floor(x) + 1; cx++)
      first = Math.min(first, Math.hypot(cx + hash(cx, cy, s) - x, cy + hash(cx, cy, s + 1) - y));
  return first;
}

/** The coverage of SVG shapes, 0 to 1. `box` is the viewBox. */
export async function coverage(shapes, box, w, h) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${w}" height="${h}" preserveAspectRatio="none"><g fill="#fff" stroke="none">${shapes}</g></svg>`;
  const { data } = await sharp(Buffer.from(svg))
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = (data[i * 4 + 3] / 255) * (data[i * 4] / 255);
  return out;
}
/** Euclidean distance to the outside, in pixels (Felzenszwalb). */
export function inside(cov, w, h) {
  const INF = 1e12;
  const f = new Float64Array(w * h);
  for (let i = 0; i < f.length; i++) f[i] = cov[i] > 0.5 ? INF : 0;
  const line = (n, get, set) => {
    const v = new Int32Array(n);
    const z = new Float64Array(n + 1);
    const g = new Float64Array(n);
    for (let q = 0; q < n; q++) g[q] = get(q);
    let k = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s;
      do {
        const r = v[k];
        s = (g[q] + q * q - g[r] - r * r) / (2 * q - 2 * r);
      } while (s <= z[k] && --k > -1);
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      set(q, (q - v[k]) ** 2 + g[v[k]]);
    }
  };
  for (let x = 0; x < w; x++)
    line(
      h,
      (y) => f[y * w + x],
      (y, d) => (f[y * w + x] = d),
    );
  for (let y = 0; y < h; y++)
    line(
      w,
      (x) => f[y * w + x],
      (x, d) => (f[y * w + x] = d),
    );
  const out = new Float32Array(w * h);
  // The border of the picture is no outside: a strip that tiles must not round off there.
  for (let i = 0; i < out.length; i++)
    out[i] = Math.max(0, Math.sqrt(Math.min(f[i], 1e8)) - 1 + cov[i]);
  return out;
}

/** Blurs by three box filters, which come near to a Gauss. */
export function blur(src, w, h, r) {
  if (r < 0.5) return Float32Array.from(src);
  let a = Float32Array.from(src);
  const n = Math.max(1, Math.round(r / 1.7));
  for (let pass = 0; pass < 3; pass++) {
    const b = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      let sum = 0;
      const at = (x) => a[y * w + Math.min(w - 1, Math.max(0, x))];
      for (let x = -n; x <= n; x++) sum += at(x);
      for (let x = 0; x < w; x++) {
        b[y * w + x] = sum / (2 * n + 1);
        sum += at(x + n + 1) - at(x - n);
      }
    }
    const c = new Float32Array(w * h);
    for (let x = 0; x < w; x++) {
      let sum = 0;
      const at = (y) => b[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = -n; y <= n; y++) sum += at(y);
      for (let y = 0; y < h; y++) {
        c[y * w + x] = sum / (2 * n + 1);
        sum += at(y + n + 1) - at(y - n);
      }
    }
    a = c;
  }
  return a;
}

/**
 * For a picture that is cut in nine: between its borders every row and column runs evenly from one
 * border to the other, so that it can be stretched without showing it.
 */
export function stretchable(raw, w, h, [left, top]) {
  const between = (from, a, b, t) => {
    for (let c = 0; c < 4; c++) raw[from + c] = Math.round(raw[a + c] * (1 - t) + raw[b + c] * t);
  };
  for (let y = 0; y < h; y++)
    for (let x = left; x < w - left; x++) {
      const t = (x - left + 1) / (w - 2 * left + 1);
      between((y * w + x) * 4, (y * w + left - 1) * 4, (y * w + w - left) * 4, t);
    }
  for (let y = top; y < h - top; y++)
    for (let x = 0; x < w; x++) {
      const t = (y - top + 1) / (h - 2 * top + 1);
      between((y * w + x) * 4, ((top - 1) * w + x) * 4, ((h - top) * w + x) * 4, t);
    }
  return raw;
}

/** Evens out what differs only a little from its neighbours: the eye does not see it, the file does. */
function calm(raw, w, h, far = 20) {
  const out = Buffer.from(raw);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      if (raw[i + 3] < 255) continue;
      const sum = [0, 0, 0];
      let all = 0;
      for (const [a, b] of [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
        [1, 1],
        [-1, -1],
        [1, -1],
        [-1, 1],
      ]) {
        const j = ((y + b) * w + x + a) * 4;
        const off =
          Math.abs(raw[j] - raw[i]) +
          Math.abs(raw[j + 1] - raw[i + 1]) +
          Math.abs(raw[j + 2] - raw[i + 2]);
        const weight = raw[j + 3] < 255 ? 0 : Math.max(0, 1 - off / (3 * far));
        all += weight;
        for (let c = 0; c < 3; c++) sum[c] += raw[j + c] * weight;
      }
      for (let c = 0; c < 3; c++) out[i + c] = sum[c] / all;
    }
  return out;
}

/** Writes a PNG with a palette and alpha. Below a `quality` of 100 the palette is smaller. */
export async function png(raw, w, h, to, quality) {
  await mkdir(dirname(to), { recursive: true });
  await sharp(calm(calm(raw, w, h), w, h), { raw: { width: w, height: h, channels: 4 } })
    .png({ palette: true, quality, dither: 0, effort: 10, compressionLevel: 9 })
    .toFile(to);
}
