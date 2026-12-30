// Draws leaded glass: panes of coloured glass with the light behind them, held by lead.
import { blur, cells, coverage, fbm, inside, value } from './relief.mjs';

export const GLASS = {
  ruby: [196, 18, 26],
  wine: [120, 14, 34],
  flame: [226, 92, 24],
  gold: [240, 176, 52],
  straw: [238, 212, 128],
  white: [222, 228, 214],
  pale: [178, 200, 208],
  steel: [126, 150, 168],
  slate: [66, 86, 108],
  cobalt: [30, 62, 158],
  night: [22, 34, 92],
  green: [30, 104, 66],
  moss: [84, 112, 44],
  teal: [22, 104, 112],
  violet: [92, 42, 126],
  flesh: [214, 158, 118],
  earth: [116, 70, 34],
  soot: [26, 20, 22],
};
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/**
 * `panes`: { shapes, of, tone } from the bottom up, each with lead round it. `ground`: a lattice of
 * quarries under them, { shapes, of: [colours], size }. `paint`: SVG painted on the glass in black.
 * `holes`: SVG where the glass is gone. `lead`: how wide the lead is, in units of the box.
 */
export async function glass({ box, w, h, panes = [], ground, paint, holes, lead = 2, seed = 1, sun = [0.5, 0.35, 0.9], bright = 1, edge }) {
  const [, , bw] = box.split(' ').map(Number);
  const unit = w / bw;
  const n = w * h;
  const colour = new Float32Array(n * 3);
  const alpha = new Float32Array(n);
  const leads = new Float32Array(n);
  const tone = new Float32Array(n).fill(1);
  const near = new Float32Array(n).fill(99);
  const half = lead / 2;
  if (ground) {
    const cov = await coverage(ground.shapes, box, w, h);
    const d = inside(cov, w, h);
    const [a, b] = ground.size;
    for (let i = 0; i < n; i++) {
      if (!cov[i]) continue;
      const x = (i % w) / unit;
      const y = Math.floor(i / w) / unit;
      const u = x / a + y / b + 40;
      const v = x / a - y / b + 40;
      const id = value(Math.floor(u) * 7.3, Math.floor(v) * 5.1, seed);
      const pick = ground.of[Math.floor(id * 997) % ground.of.length];
      for (let c = 0; c < 3; c++) colour[i * 3 + c] = GLASS[pick][c];
      tone[i] = 0.62 + 0.62 * (((id * 7919) % 1 + 1) % 1);
      const far = Math.min(Math.min(u % 1, 1 - (u % 1)), Math.min(v % 1, 1 - (v % 1))) * ((a * b) / Math.hypot(a, b));
      const line = Math.min(far, d[i] / unit + half * 0.3);
      near[i] = line;
      leads[i] = clamp((half * 0.8 - line) * unit + 0.5);
      alpha[i] = cov[i];
    }
  }
  for (const [k, pane] of panes.entries()) {
    const cov = await coverage(pane.shapes, box, w, h);
    const d = inside(cov, w, h);
    const out = inside(cov.map((v) => 1 - v), w, h);
    const width = (pane.lead ?? lead) / 2;
    for (let i = 0; i < n; i++) {
      const gone = (out[i] - 0.5) / unit;
      if (cov[i] > 0) {
        for (let c = 0; c < 3; c++) colour[i * 3 + c] += (GLASS[pane.of][c] - colour[i * 3 + c]) * cov[i];
        tone[i] += ((pane.tone ?? 0.8 + 0.4 * value(k * 3.7, k * 1.9, seed)) - tone[i]) * cov[i];
        near[i] = d[i] / unit;
        leads[i] = clamp((width - near[i]) * unit + 0.5) * cov[i];
        alpha[i] = Math.max(alpha[i], cov[i]);
      } else if (gone < width) {
        const line = clamp((width - gone) * unit + 0.5);
        leads[i] = Math.max(leads[i], line);
        alpha[i] = Math.max(alpha[i], line);
        near[i] = Math.min(near[i], 0);
      }
    }
  }
  if (edge) {
    const cov = await coverage(edge.shapes, box, w, h);
    for (let i = 0; i < n; i++) {
      leads[i] = Math.max(leads[i], cov[i]);
      alpha[i] = Math.max(alpha[i], cov[i]);
    }
  }
  const black = paint ? await coverage(paint, box, w, h) : null;
  const gone = holes ? await coverage(holes, box, w, h) : null;
  const H = blur(leads, w, h, 0.32 * lead * unit);
  const shade = blur(leads, w, h, 1.1 * lead * unit);
  const out = Buffer.alloc(n * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!alpha[i]) continue;
      const X = x / unit;
      const Y = y / unit;
      // The glass is uneven: streaks, bubbles, and dirt along the lead.
      const streak = fbm(X / 9 + Y / 40, Y / 3.2, seed + 9, 4);
      const bubble = cells(X / 5, Y / 5, seed + 4).near < 0.09 ? 1.25 : 1;
      const far = Math.hypot(x / w - sun[0], (y / h - sun[1]) * (h / w)) / sun[2];
      const light = (0.55 + 0.75 * streak) * bubble * (1.35 - 0.7 * clamp(far)) * (1 - 0.72 * shade[i]) * tone[i] * bright * (0.72 + 0.5 * fbm(X / 17 + 9, Y / 17, seed + 60, 3));
      const spot = clamp((light - 0.95) * 0.75);
      let rgb = [0, 1, 2].map((c) => {
        const v = colour[i * 3 + c] * light;
        return v + (255 - v) * spot * (0.35 + colour[i * 3 + c] / 420);
      });
      if (black) rgb = rgb.map((v) => v * (1 - black[i] * 0.94));
      let a = alpha[i];
      if (gone && gone[i] > 0) {
        rgb = rgb.map((v) => v * (1 - gone[i]));
        a *= 1 - gone[i] * 0.45;
      }
      const at = (p, q) => H[clamp(q, 0, h - 1) * w + clamp(p, 0, w - 1)];
      const lit = clamp(0.5 + ((at(x + 1, y) - at(x - 1, y)) * 0.8 + (at(x, y + 1) - at(x, y - 1))) * unit * 0.55);
      const grain = 0.8 + 0.4 * fbm(X * 1.4, Y * 1.4, seed + 20, 2);
      const metal = [70, 72, 80].map((v) => (12 + v * lit ** 1.8 * 1.5) * grain);
      for (let c = 0; c < 3; c++) out[i * 4 + c] = clamp(rgb[c] * (1 - leads[i]) + metal[c] * leads[i], 0, 255);
      out[i * 4 + 3] = Math.round(clamp(Math.max(a, leads[i] * alpha[i])) * 255);
    }
  return out;
}
