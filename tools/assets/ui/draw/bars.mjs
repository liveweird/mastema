// The lancets of the slots, and the rose of health and energy.
import { circle, pane, path, polar } from './shapes.mjs';
import { random } from './raster.mjs';

const lancet = (i) =>
  path(
    `M${2 + i} ${158 - i}V58C${2 + i} ${34 + i * 0.4} ${22 + i * 0.5} ${15 + i} 50 ${1.5 + i * 1.3}C${78 - i * 0.5} ${15 + i} ${98 - i} ${34 + i * 0.4} ${98 - i} 58V${158 - i}Z`,
  );
const slot = (of, seed) => ({
  w: 160,
  h: 256,
  box: '0 0 100 160',
  ground: { shapes: lancet(2), of, size: [21, 33] },
  lead: 1.7,
  edge: { shapes: `${lancet(0)}<g fill="#000">${lancet(4.2)}</g>` },
  seed,
  sun: [0.5, 0.34, 0.95],
  bright: 0.6,
});

/** The panes of a ring of the rose, twenty of them, each with a round outer end. */
const petals = (of, r0, r1, lobe) =>
  Array.from({ length: 20 }, (_, i) => {
    const from = i * 18 - 90;
    const outer = Array.from({ length: 9 }, (_, k) =>
      polar(110, 110, r1 + lobe * Math.sin((k / 8) * Math.PI), from + (18 * k) / 8),
    );
    const inner = Array.from({ length: 4 }, (_, k) => polar(110, 110, r0, from + 18 - 6 * k));
    const tone = 0.95 + ((i * 37) % 11) / 22;
    return pane(of[(i * 7) % of.length], `M${[...outer, ...inner].join('L')}Z`, tone);
  });
/** What has fallen out of such a ring: shards are left in the lead. */
const fallen = (r0, r1, seed) => {
  const r = random(seed);
  const k = r1 - r0;
  return Array.from({ length: 20 }, (_, i) => {
    const p = (q, d) => polar(110, 110, q, i * 18 - 90 + d, 1);
    const hole = [
      p(r0 + 2, 1.5),
      p(r0 + 2, 16.5),
      p(r0 + k * (0.2 + r() * 0.3), 14 + r() * 2),
      p(r0 + k * (0.7 + r() * 0.3), 12 + r() * 4),
      p(r1 - k * 0.3 * r(), 9 + r() * 5),
      p(r0 + k * (0.45 + r() * 0.3), 5 + r() * 4),
      p(r1 - k * 0.1, 1.5 + r() * 4),
      p(r0 + k * 0.4, 1.8),
    ];
    return path(`M${hole.join('L')}Z`);
  }).join('');
};
const rose = (seed, more) => ({
  w: 352,
  h: 352,
  box: '0 0 220 220',
  lead: 3.2,
  sun: [0.5, 0.5, 1.6],
  bright: 0.92,
  seed,
  ...more,
});

export const BARS = {
  'slot/blue': slot(['cobalt', 'cobalt', 'night', 'slate'], 3),
  'slot/green': slot(['green', 'teal', 'green', 'night'], 5),
  'slot/violet': slot(['violet', 'night', 'wine', 'violet'], 8),
  'bar/rose-health': rose(18, {
    panes: petals(['ruby', 'ruby', 'wine', 'ruby', 'flame'], 68, 99, 8),
  }),
  'bar/rose-energy': rose(19, { panes: petals(['straw', 'gold', 'straw', 'white'], 50, 66, 0) }),
  'bar/rose-gone': rose(20, {
    panes: [
      ...petals(['wine'], 68, 99, 8),
      ...petals(['earth'], 50, 66, 0),
      pane('night', circle(110, 110, 47), 0.35),
    ],
    holes: fallen(68, 101, 4) + fallen(50, 66, 9),
    bright: 0.32,
  }),
};
