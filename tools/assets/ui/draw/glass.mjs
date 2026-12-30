// Draws leaded glass: panes of coloured glass with the light behind them, held by lead.
import { blur, coverage, fbm, inside, nearest, value } from './raster.mjs';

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

/** What is known of every pixel: its colour, how much light comes through, how much of it is lead. */
class Window {
  constructor(box, w, h, lead) {
    const n = w * h;
    Object.assign(this, { box, w, h, n, lead, unit: w / Number(box.split(' ')[2]) });
    this.colour = new Float32Array(n * 3);
    this.tone = new Float32Array(n).fill(1);
    this.alpha = new Float32Array(n);
    this.leads = new Float32Array(n);
  }

  cover(shapes) {
    return coverage(shapes, this.box, this.w, this.h);
  }

  /** A lattice of quarries, `size` wide and high, their colours and tones by chance. */
  async quarries({ shapes, of, size: [a, b] }, seed) {
    const { w, h, unit, lead } = this;
    const cov = await this.cover(shapes);
    const d = inside(cov, w, h);
    for (let i = 0; i < this.n; i++) {
      if (!cov[i]) continue;
      const x = (i % w) / unit;
      const y = Math.floor(i / w) / unit;
      const u = x / a + y / b + 40;
      const v = x / a - y / b + 40;
      const id = value(Math.floor(u) * 7.3, Math.floor(v) * 5.1, seed);
      const glass = GLASS[of[Math.floor(id * 997) % of.length]];
      for (let c = 0; c < 3; c++) this.colour[i * 3 + c] = glass[c];
      this.tone[i] = 0.62 + 0.62 * ((id * 7919) % 1);
      const side = (t) => Math.min(t % 1, 1 - (t % 1));
      const far = Math.min(side(u), side(v)) * ((a * b) / Math.hypot(a, b));
      const line = Math.min(far, d[i] / unit + lead * 0.15);
      this.leads[i] = clamp((lead * 0.4 - line) * unit + 0.5);
      this.alpha[i] = cov[i];
    }
  }

  /** One pane, over all that is there, with lead on both sides of its edge. */
  async pane({ shapes, of, tone, lead = this.lead }) {
    const { w, h, unit, colour, leads, alpha } = this;
    const cov = await this.cover(shapes);
    const within = inside(cov, w, h);
    const beyond = inside(
      cov.map((v) => 1 - v),
      w,
      h,
    );
    for (let i = 0; i < this.n; i++) {
      const gone = (beyond[i] - 0.5) / unit;
      if (cov[i] > 0) {
        for (let c = 0; c < 3; c++)
          colour[i * 3 + c] += (GLASS[of][c] - colour[i * 3 + c]) * cov[i];
        this.tone[i] += (tone - this.tone[i]) * cov[i];
        leads[i] = clamp((lead / 2 - within[i] / unit) * unit + 0.5) * cov[i];
        alpha[i] = Math.max(alpha[i], cov[i]);
      } else if (gone < lead / 2) {
        const line = clamp((lead / 2 - gone) * unit + 0.5);
        leads[i] = Math.max(leads[i], line);
        alpha[i] = Math.max(alpha[i], line);
      }
    }
  }

  /** Lead with no glass in it. */
  async solid(shapes) {
    const cov = await this.cover(shapes);
    for (let i = 0; i < this.n; i++) {
      this.leads[i] = Math.max(this.leads[i], cov[i]);
      this.alpha[i] = Math.max(this.alpha[i], cov[i]);
    }
  }
}

/**
 * `panes`: { shapes, of, tone, lead } from the bottom up. `ground`: a lattice of quarries under them,
 * { shapes, of: [colours], size }. `edge`: { shapes } of solid lead. `paint`: what is painted on the
 * glass in black. `holes`: where the glass is gone. `mask`: what is seen of it all. These are SVG.
 * `lead`: how wide the lead is, in units of the box. `sun`: where it stands and how far it reaches,
 * in shares of the picture. `rough`: how uneven the glass is.
 */
export async function glass({
  box,
  w,
  h,
  panes = [],
  ground,
  edge,
  paint,
  holes,
  mask,
  lead = 2,
  seed = 1,
  sun = [0.5, 0.35, 0.9],
  bright = 1,
  rough = 1,
}) {
  const window = new Window(box, w, h, lead);
  const { n, unit, colour, tone, alpha, leads } = window;
  if (ground) await window.quarries(ground, seed);
  for (const [k, pane] of panes.entries())
    await window.pane({ ...pane, tone: pane.tone ?? 0.8 + 0.4 * value(k * 3.7, k * 1.9, seed) });
  if (edge) await window.solid(edge.shapes);
  const black = paint && (await window.cover(paint));
  const gone = holes && (await window.cover(holes));
  const seen = mask && (await window.cover(mask));
  const high = blur(leads, w, h, 0.32 * lead * unit);
  const shade = blur(leads, w, h, 1.1 * lead * unit);
  const out = Buffer.alloc(n * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!alpha[i]) continue;
      const X = x / unit;
      const Y = y / unit;
      // The glass is uneven: streaks, bubbles, and dirt along the lead.
      const uneven = (noise) => 0.5 + (noise - 0.5) * rough;
      const streak = uneven(fbm(X / 9 + Y / 40, Y / 3.2, seed + 9, 4));
      const bubble = nearest(X / 5, Y / 5, seed + 4) < 0.09 ? 1.25 : 1;
      const cloud = 0.72 + 0.5 * uneven(fbm(X / 17 + 9, Y / 17, seed + 60, 3));
      const far = Math.hypot(x / w - sun[0], (y / h - sun[1]) * (h / w)) / sun[2];
      const day = (1.35 - 0.7 * clamp(far)) * (1 - 0.72 * shade[i]);
      const light = (0.55 + 0.75 * streak) * bubble * day * tone[i] * bright * cloud;
      const spot = clamp((light - 0.95) * 0.75);
      const dark = black ? 1 - black[i] * 0.94 : 1;
      const lost = gone ? gone[i] : 0;
      // The lead is round, and lit from above on the left.
      const at = (p, q) => high[clamp(q, 0, h - 1) * w + clamp(p, 0, w - 1)];
      const slope = (at(x + 1, y) - at(x - 1, y)) * 0.8 + (at(x, y + 1) - at(x, y - 1));
      const lit = clamp(0.5 + slope * unit * 0.55);
      const grain = 0.8 + 0.4 * fbm(X * 1.4, Y * 1.4, seed + 20, 2);
      for (let c = 0; c < 3; c++) {
        const of = colour[i * 3 + c];
        const pure = of * light;
        const through = (pure + (255 - pure) * spot * (0.35 + of / 420)) * dark * (1 - lost);
        const metal = (12 + [70, 72, 80][c] * lit ** 1.8 * 1.5) * grain;
        out[i * 4 + c] = clamp(through * (1 - leads[i]) + metal * leads[i], 0, 255);
      }
      const whole = Math.max(alpha[i] * (1 - lost * 0.45), leads[i] * alpha[i]);
      out[i * 4 + 3] = Math.round(clamp(whole) * (seen ? seen[i] : 1) * 255);
    }
  return out;
}
