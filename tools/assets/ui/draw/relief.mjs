// Turns flat SVG shapes into lit relief: iron, bone, wax and linen, by a height map of its own.
// Everything the look "Ossuary" is made of comes from here. Nothing but sharp and arithmetic.
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

import sharp from 'sharp';

/* ---- chance and noise ---- */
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
/** `wrap` makes it tile after so many cells. */
export function value(x, y, s = 0, wrap = 0) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const w = (n) => (wrap ? ((n % wrap) + wrap) % wrap : n);
  const u = ease(x - x0);
  const v = ease(y - y0);
  const a = hash(w(x0), w(y0), s);
  const b = hash(w(x0 + 1), w(y0), s);
  const c = hash(w(x0), w(y0 + 1), s);
  const d = hash(w(x0 + 1), w(y0 + 1), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, s = 0, octaves = 4, wrap = 0) {
  let sum = 0;
  let size = 0.5;
  let all = 0;
  for (let i = 0; i < octaves; i++) {
    sum += size * value(x * 2 ** i, y * 2 ** i, s + i * 17, wrap && wrap * 2 ** i);
    all += size;
    size *= 0.5;
  }
  return sum / all;
}
/** Distance to the nearest point of a jittered grid, and to the border between two of them. */
export function cells(x, y, s = 0, wrap = 0) {
  const w = (n) => (wrap ? ((n % wrap) + wrap) % wrap : n);
  let first = 9;
  let second = 9;
  let id = 0;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = Math.floor(x) + i;
      const cy = Math.floor(y) + j;
      const px = cx + hash(w(cx), w(cy), s);
      const py = cy + hash(w(cx), w(cy), s + 1);
      const d = Math.hypot(px - x, py - y);
      if (d < first) {
        second = first;
        first = d;
        id = hash(w(cx), w(cy), s + 2);
      } else if (d < second) second = d;
    }
  return { near: first, edge: second - first, id };
}

/* ---- pictures ---- */
/** The coverage of SVG shapes, 0 to 1, drawn white. `box` is the viewBox. */
export async function coverage(shapes, box, w, h) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${w}" height="${h}" preserveAspectRatio="none"><g fill="#fff" stroke="none">${shapes}</g></svg>`;
  const { data } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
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
  for (let x = 0; x < w; x++) line(h, (y) => f[y * w + x], (y, d) => (f[y * w + x] = d));
  for (let y = 0; y < h; y++) line(w, (x) => f[y * w + x], (x, d) => (f[y * w + x] = d));
  const out = new Float32Array(w * h);
  // The border of the picture is no outside: a strip that tiles must not round off there.
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.sqrt(Math.min(f[i], 1e8)) - 1 + cov[i]);
  return out;
}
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

/* ---- what things are made of ---- */
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const step = (a, b, v) => ease(clamp((v - a) / (b - a)));

const MATERIALS = {
  iron: {
    // Beaten by hand: wide flat dents, and a skin of scale.
    rough: (x, y, s) => cells(x / 42, y / 42, s).near * 2.6 + fbm(x / 7, y / 7, s + 5, 3) * 0.75,
    colour: (x, y, s, low, edge) => {
      const rust = step(0.56, 0.78, fbm(x / 60, y / 60, s + 40, 5) + low * 0.3);
      const base = mix([33, 32, 34], [58, 54, 52], fbm(x / 16, y / 16, s + 60, 4));
      return mix(mix(base, [84, 46, 28], rust * 0.6), [178, 168, 152], edge * (1 - rust * 0.4));
    },
    shine: 0.5,
    tight: 14,
  },
  dark: {
    rough: (x, y, s) => fbm(x / 6, y / 6, s, 3) * 1.2,
    colour: (x, y, s) => mix([17, 13, 12], [30, 23, 20], fbm(x / 18, y / 18, s + 9, 4)),
    shine: 0.03,
    tight: 6,
  },
  bone: {
    rough: (x, y, s) => fbm(x / 9, y / 3.4, s, 3) * 1.1 - step(0.035, 0, cells(x / 40, y / 24, s + 8).edge) * 1.4,
    colour: (x, y, s, low, edge) => {
      const old = mix([220, 203, 164], [168, 138, 90], step(0.34, 0.68, fbm(x / 22, y / 22, s + 3, 4)));
      return mix(mix(old, [52, 30, 16], clamp(low * 2)), [250, 240, 214], edge * 0.7);
    },
    shine: 0.12,
    tight: 9,
    soft: 0.28,
  },
  blood: {
    rough: (x, y, s) => fbm(x / 9, y / 3.4, s, 3) * 1.0 - step(0.035, 0, cells(x / 40, y / 24, s + 8).edge) * 1.2,
    colour: (x, y, s, low, edge) => {
      const wet = step(0.34, 0.6, fbm(x / 26, y / 18, s + 3, 4) + 0.06);
      const base = mix([214, 178, 138], [146, 20, 12], 0.3 + wet * 0.7);
      return mix(mix(base, [44, 6, 5], clamp(low * 2)), [255, 206, 178], edge * 0.55);
    },
    shine: 0.4,
    tight: 26,
    soft: 0.22,
  },
  wax: {
    rough: (x, y, s) => fbm(x / 11, y / 11, s, 2) * 1.2,
    colour: (x, y, s, low) => mix([92, 17, 14], [36, 5, 5], clamp(low * 1.3 + fbm(x / 14, y / 14, s, 2) * 0.3)),
    shine: 0.6,
    tight: 30,
    soft: 0.15,
  },
  wool: {
    rough: (x, y, s) => (Math.sin(x * 1.1 + y * 0.9) + Math.sin(y * 1.4 - x * 0.6)) * 0.3 + fbm(x / 6, y / 14, s, 3) * 2,
    colour: (x, y, s, low, edge) => mix(mix([66, 46, 38], [38, 27, 24], fbm(x / 20, y / 30, s, 3)), mix([14, 9, 8], [128, 100, 78], edge), clamp(low * 1.2 + edge * 0.5)),
    shine: 0.02,
    tight: 5,
    soft: 0.15,
  },
  steel: {
    rough: (x, y, s) => cells(x / 30, y / 30, s).near * 1.1 + fbm(x / 9, y / 9, s, 2) * 0.35,
    colour: (x, y, s, low, edge) => mix(mix([112, 106, 98], [150, 142, 128], fbm(x / 26, y / 26, s, 4)), mix([34, 26, 22], [255, 246, 226], edge), clamp(low * 1.3 + edge * 0.6)),
    shine: 0.5,
    tight: 16,
  },
  stone: {
    rough: (x, y, s) => fbm(x / 22, y / 22, s, 5, 0) * 5,
    colour: (x, y, s, low) => mix(mix([34, 29, 27], [50, 43, 38], fbm(x / 30, y / 30, s + 3, 4)), [10, 7, 6], clamp(low * 1.4)),
    shine: 0.02,
    tight: 5,
  },
  tallow: {
    rough: (x, y, s) => fbm(x / 14, y / 22, s, 3) * 1.6,
    colour: (x, y, s, low, edge) => mix(mix([226, 204, 156], [196, 162, 104], fbm(x / 30, y / 40, s, 3)), mix([92, 56, 26], [255, 244, 212], edge), clamp(low * 1.1 + edge * 0.5)),
    shine: 0.28,
    tight: 20,
    soft: 0.45,
  },
  melt: {
    rough: () => 0,
    colour: () => [255, 214, 130],
    shine: 0.5,
    tight: 20,
    soft: 0.8,
  },
  plaster: {
    // It tiles after 256 units of the box.
    rough: (x, y, s) => (fbm(x / 128, y / 128, s, 6, 8) * 20 + fbm(x / 32, y / 32, s + 7, 4, 32) * 6) * 1.1,
    colour: (x, y, s) => mix([150, 118, 84], [108, 80, 56], fbm(x / 128, y / 128, s + 3, 5, 8)),
    shine: 0,
    tight: 5,
    soft: 0.3,
  },
  linen: {
    rough: (x, y, s) => (Math.sin(x * 1.5) + Math.sin(y * 1.5)) * 0.25 + fbm(x / 4, y / 4, s, 2) * 1.1,
    colour: (x, y, s, low) => mix(mix([206, 192, 158], [150, 128, 90], fbm(x / 16, y / 16, s, 3)), [62, 42, 26], clamp(low * 1.6)),
    shine: 0.02,
    tight: 5,
    soft: 0.2,
  },
  amber: {
    rough: () => 0,
    colour: (x, y, s, low, edge) => mix([196, 122, 38], [255, 214, 130], edge),
    shine: 0.5,
    tight: 24,
  },
  red: {
    rough: () => 0,
    colour: (x, y, s, low, edge) => mix([150, 22, 14], [255, 130, 100], edge * 0.8),
    shine: 0.7,
    tight: 26,
  },
};

/**
 * Layers from the bottom up. Each: `shapes` (SVG), `of` (a material), `r` (how wide its rounded edge
 * is, in viewBox units), `high` (how far it stands out, same units), `on` (true: it follows what lies
 * under it), `cut` (SVG that is carved into it, `deep` units).
 */
export async function relief({ box, w, h, layers, seed = 1, light = 1, shadow = 1, power = 1.15 }) {
  const [, , bw] = box.split(' ').map(Number);
  const unit = w / bw;
  const n = w * h;
  const H = new Float32Array(n);
  const alpha = new Float32Array(n);
  const of = new Uint8Array(n);
  const names = Object.keys(MATERIALS);
  for (const [k, layer] of layers.entries()) {
    const cov = layer.mask ?? (await coverage(layer.shapes, box, w, h));
    const d = inside(cov, w, h);
    const r = Math.max(1, (layer.r ?? 2) * unit);
    const high = (layer.high ?? 2) * unit;
    const material = MATERIALS[layer.of];
    const under = layer.on ? blur(H, w, h, 1.5 * unit) : null;
    let carved = null;
    if (layer.cut) carved = blur(await coverage(layer.cut, box, w, h), w, h, 0.3 * unit);
    const grain = (layer.grain ?? 1) * unit * 0.16;
    for (let i = 0; i < n; i++) {
      if (cov[i] <= 0) continue;
      const t = Math.min(1, d[i] / r);
      const round = layer.roof ? t : Math.sqrt(1 - (1 - t) ** 2);
      const x = (i % w) / unit;
      const y = Math.floor(i / w) / unit;
      let top = (layer.lift ?? 0) * unit + high * round + (under ? under[i] : 0);
      top += material.rough(x * 4, y * 4, seed + k * 31) * grain;
      if (carved) top -= carved[i] * (layer.deep ?? 1) * unit;
      H[i] += (top - H[i]) * cov[i];
      if (cov[i] > 0.5) of[i] = names.indexOf(layer.of);
      alpha[i] += (1 - alpha[i]) * cov[i];
    }
  }
  const near = blur(H, w, h, 0.9 * unit);
  const wide = blur(H, w, h, 3.5 * unit);
  const out = Buffer.alloc(n * 4);
  const norm = (v) => {
    const l = Math.hypot(...v);
    return v.map((c) => c / l);
  };
  const key = norm([-0.55, -0.72, 0.62]);
  const cold = norm([0.75, 0.35, 0.5]);
  const half = norm([key[0], key[1], key[2] + 1]);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!alpha[i]) continue;
      const at = (a, b) => H[Math.min(h - 1, Math.max(0, b)) * w + Math.min(w - 1, Math.max(0, a))];
      const nx = -(at(x + 1, y) - at(x - 1, y)) * 0.5 * power;
      const ny = -(at(x, y + 1) - at(x, y - 1)) * 0.5 * power;
      const l = Math.hypot(nx, ny, 1);
      const N = [nx / l, ny / l, 1 / l];
      const dot = (a) => N[0] * a[0] + N[1] * a[1] + N[2] * a[2];
      let shade = 1;
      for (let s = 1; s <= 9; s++) {
        const far = s * 0.42 * unit;
        const over = at(Math.round(x - far * 0.6), Math.round(y - far * 0.8)) - H[i] - far * 0.62;
        if (over > 0) shade = Math.min(shade, 1 - clamp(over / (0.8 * unit)) * 0.75);
      }
      const material = MATERIALS[names[of[i]]];
      const low = clamp((near[i] - H[i]) / (0.9 * unit)) * 0.6 + clamp((wide[i] - H[i]) / (2.6 * unit)) * 0.6;
      const edge = clamp((H[i] - near[i]) / (0.55 * unit) - 0.12);
      const colour = material.colour((x / unit) * 4, (y / unit) * 4, seed, low, edge);
      const soft = material.soft ?? 0;
      const lit = Math.max(0, (dot(key) + soft) / (1 + soft)) * (1 - shadow + shadow * shade);
      const rim = Math.max(0, dot(cold));
      const shine = Math.max(0, dot(half)) ** material.tight * material.shine * shade;
      const dim = 1 - clamp(low) * 0.55;
      const by = [0.2 + lit * 1.12 + rim * 0.1, 0.19 + lit * 1.0 + rim * 0.13, 0.2 + lit * 0.86 + rim * 0.2];
      for (let c = 0; c < 3; c++) {
        const v = colour[c] * by[c] * dim * light + shine * [255, 232, 200][c] * light;
        out[i * 4 + c] = clamp(255 * (1 - Math.exp(-(v / 255) * 1.75)) * 1.12, 0, 255);
      }
      out[i * 4 + 3] = Math.round(alpha[i] * 255);
    }
  return out;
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
      for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const j = ((y + b) * w + x + a) * 4;
        const off = Math.abs(raw[j] - raw[i]) + Math.abs(raw[j + 1] - raw[i + 1]) + Math.abs(raw[j + 2] - raw[i + 2]);
        const weight = raw[j + 3] < 255 ? 0 : Math.max(0, 1 - off / (3 * far));
        all += weight;
        for (let c = 0; c < 3; c++) sum[c] += raw[j + c] * weight;
      }
      for (let c = 0; c < 3; c++) out[i + c] = sum[c] / all;
    }
  return out;
}

/** Writes a small PNG: a palette with alpha. */
export async function png(raw, w, h, to, colours = 128) {
  await mkdir(dirname(to), { recursive: true });
  if (colours) raw = calm(calm(raw, w, h), w, h);
  let image = sharp(raw, { raw: { width: w, height: h, channels: 4 } });
  image = colours ? image.png({ palette: true, colours, dither: 0, effort: 10, compressionLevel: 9 }) : image.png({ compressionLevel: 9 });
  await image.toFile(to);
}
