// Bands, tags, buttons and choices. What is wide is cut in nine, so its middle must bear stretching.
import { arc, circle, pane, ring } from './shapes.mjs';

const EVEN = [0.5, 0.5, 1.6];
const band = (of, tone, seed, more) => ({
  w: 200,
  h: 88,
  box: '0 0 100 44',
  panes: [pane(of, 'M2 2H98V42H2Z', tone)],
  lead: 3,
  sun: EVEN,
  seed,
  ...more,
});
const button = (of, tone, seed, more) => ({
  w: 256,
  h: 96,
  box: '0 0 128 48',
  panes: [
    pane(of, 'M22 2H106V46H22Z', tone),
    pane(of, 'M2 24L14 2H22V46H14Z', tone * 0.75),
    pane(of, 'M126 24L114 2H106V46H114Z', tone * 0.75),
  ],
  lead: 2.8,
  sun: EVEN,
  seed,
  ...more,
});
const roundel = (panes, seed, more) => ({ w: 128, h: 128, box: '0 0 64 64', panes, seed, ...more });
const tag = (ends, tone, seed) => ({
  w: 256,
  h: 80,
  box: '0 0 128 40',
  panes: [
    pane(ends, 'M2 20L12 3H24V37H12Z', tone),
    pane(ends, 'M126 20L116 3H104V37H116Z', tone),
    pane('soot', 'M24 3H104V37H24Z', 0.6),
  ],
  lead: 2.6,
  seed,
});

/** A corner of the dialog: a quarter of a rose. */
const corner = (x, y, from) => {
  const part = (r0, r1, a0, a1) => arc(r0, r1, from + a0, from + a1, x, y);
  return [
    pane('ruby', part(8, 19, 0, 30), 0.62),
    pane('wine', part(8, 19, 30, 60), 0.95),
    pane('ruby', part(8, 19, 60, 90), 0.62),
    pane('gold', part(0, 8, 0, 90), 0.55),
  ];
};

/** The bar of the loading: thirty panes of 24 pixels each, lit or dark in the same lead. */
const LIGHTS = 'gold straw gold flame straw gold straw ruby straw gold'.split(' ');
const row = (light) => ({
  w: 720,
  h: 32,
  box: '0 0 360 16',
  panes: Array.from({ length: 30 }, (_, i) =>
    pane(
      LIGHTS[i % LIGHTS.length],
      `M${Math.max(1, i * 12)} 1H${Math.min(359, i * 12 + 12)}V15H${Math.max(1, i * 12)}Z`,
      light * (0.9 + ((i * 7) % 5) / 14),
    ),
  ),
  lead: 1.8,
  sun: EVEN,
  seed: 104,
  quality: 80,
});

export const FRAMES = {
  'panel/band': band('straw', 0.72, 21, { bright: 0.98 }),
  'panel/band-dark': band('earth', 0.42, 22),
  'panel/band-red': band('wine', 1.05, 23),
  'panel/tag': tag('ruby', 1.1, 24),
  'button/rest': button('night', 0.7, 28),
  'button/hover': button('cobalt', 1.25, 29),
  'button/main': button('gold', 0.95, 30),
  'choice/rest': roundel([pane('slate', circle(32, 32, 29), 0.4)], 31, { lead: 3 }),
  'choice/chosen': roundel(
    [...ring(20, 29, 8, ['ruby', 'gold'], 32, 32), pane('straw', circle(32, 32, 20), 1.15)],
    32,
    { lead: 2.6, sun: EVEN },
  ),
  'panel/tag-warn': { ...tag('flame', 1.15, 101), quality: 90 },
  'panel/dialog': {
    w: 192,
    h: 192,
    box: '0 0 96 96',
    panes: [
      pane('night', 'M3 3H93V93H3Z', 0.75),
      pane('night', 'M12 12H84V84H12Z', 0.2),
      ...corner(3, 3, 0),
      ...corner(93, 3, 90),
      ...corner(93, 93, 180),
      ...corner(3, 93, 270),
    ],
    lead: 2.2,
    sun: EVEN,
    seed: 102,
    borders: [48, 48],
  },
  'field/rest': {
    w: 128,
    h: 96,
    box: '0 0 64 48',
    panes: [pane('night', 'M2 2H62V46H2Z', 0.3)],
    lead: 2,
    sun: EVEN,
    seed: 103,
    borders: [16, 16],
  },
  'slider/track': {
    w: 128,
    h: 16,
    box: '0 0 64 8',
    panes: [pane('night', 'M.8 4L3.4 .8H60.6L63.2 4L60.6 7.2H3.4Z', 0.6)],
    lead: 1.5,
    sun: EVEN,
    seed: 105,
    borders: [8, 7],
  },
  'slider/thumb': {
    w: 48,
    h: 48,
    box: '0 0 32 32',
    panes: [
      ...ring(8.5, 14.8, 6, ['ruby', 'gold'], 16, 16),
      pane('straw', circle(16, 16, 8.5), 1.2),
    ],
    lead: 2,
    sun: EVEN,
    seed: 106,
  },
  'loading/gone': row(0.17),
  'loading/lit': row(1.05),
};
