// The pictures of "Leadlight": node leadlight.mjs [part of a name]
import { random, png } from './relief.mjs';
import { glass } from './glass.mjs';
import { coffin, path, turn } from './shapes.mjs';

const OUT = new URL('../art/', import.meta.url).pathname;
const PICTURES = {};
/** Drawn at 1.5 pixels a pixel of a screen 1080 high: larger ones cost more than they show. */
const small = (name, n) => Math.round(/^(slot|bar|title)/.test(name) ? n * 0.8 : /^icon/.test(name) ? 112 : n);
const add = (name, w, h, more, colours = 72) => (PICTURES[name] = { w: small(name, w), h: small(name, h), colours: Math.min(colours, 56), ...more });
const pane = (of, shapes, more = {}) => ({ of, shapes: shapes.startsWith('<') ? shapes : path(shapes), ...more });
const at = (deg, x, y, s, list) => list.map((p) => ({ ...p, shapes: turn(deg, x, y, p.shapes, s) }));
const circle = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;

/* ---- icons: a few pieces each ---- */
const SWORD = (long = 36) => [
  pane('white', `M-5 0V${-long + 8}L0 ${-long}V0Z`, { tone: 1.25 }),
  pane('pale', `M0 0V${-long}L5 ${-long + 8}V0Z`, { tone: 0.95 }),
  pane('gold', 'M-12 0H12V6.500H-12Z', { tone: 1.15 }),
  pane('ruby', 'M-3.500 6.500H3.500V15.500H-3.500Z', { tone: 1.2 }),
  pane('gold', circle(0, 18.5, 4.6), { tone: 1.2 }),
];
const arc = (r0, r1, a0, a1, cx = 32, cy = 32) => {
  const p = (r, a) => `${(cx + r * Math.cos((a * Math.PI) / 180)).toFixed(2)} ${(cy + r * Math.sin((a * Math.PI) / 180)).toFixed(2)}`;
  const steps = Math.max(2, Math.ceil(Math.abs(a1 - a0) / 8));
  const list = (r, from, to) => Array.from({ length: steps + 1 }, (_, i) => p(typeof r === 'function' ? r(from + ((to - from) * i) / steps) : r, from + ((to - from) * i) / steps));
  return `M${[...list(r1, a0, a1), ...list(r0, a1, a0)].join('L')}Z`;
};
const SHIELD = (k, a = 'ruby', b = 'wine') => [
  pane(a, `M0 ${-26 * k}H${11 * k}L${19 * k} ${-12 * k}L${15.2 * k} ${4 * k}H0Z`, { tone: 1.1 }),
  pane(b, `M0 ${-26 * k}H${-11 * k}L${-19 * k} ${-12 * k}L${-15.2 * k} ${4 * k}H0Z`, { tone: 1.3 }),
  pane(b, `M0 ${4 * k}H${15.2 * k}L${9.5 * k} ${27 * k}H0Z`, { tone: 1.3 }),
  pane(a, `M0 ${4 * k}H${-15.2 * k}L${-9.5 * k} ${27 * k}H0Z`, { tone: 1.1 }),
];
const BURST = (cx, cy, r0, r1, angles, colours) =>
  angles.map((a, i) => {
    const p = (r, d) => `${(cx + r * Math.cos(((a + d) * Math.PI) / 180)).toFixed(1)} ${(cy + r * Math.sin(((a + d) * Math.PI) / 180)).toFixed(1)}`;
    return pane(colours[i % colours.length], `M${p(r0, -13)}L${p(r1, 0)}L${p(r0, 13)}Z`, { tone: 1.2 });
  });

const ICONS = {
  'skill/cleave': [
    ...[0, 1, 2].map((i) => pane(['wine', 'ruby', 'flame'][i], arc((a) => 27.5 - (a + 175) / 9, 31.5, -175 + i * 42, -133 + i * 42, 32, 36), { tone: 1.15 })),
    ...at(54, 27, 43, 1, SWORD(36)),
  ],
  'skill/shield-bash': [
    ...at(-13, 24, 32, 1.08, SHIELD(1, 'steel', 'pale')),
    pane('gold', turn(-13, 24, 32, circle(0, -5, 7)), { tone: 1.2 }),
    ...BURST(38, 31, 9, 26, [-52, -18, 16, 50], ['gold', 'flame']),
  ],
  'skill/overhead-smash': [
    ...BURST(32, 52, 8, 31, [-172, -140, -40, -8], ['flame', 'gold', 'gold', 'flame']),
    pane('earth', 'M2 54H62L54 62H10Z', { tone: 1.3 }),
    ...at(180, 32, 19, 1.02, SWORD(37)),
  ],
  'skill/whirlwind': [
    ...[0, 120, 240].flatMap((a) =>
      at(a, 32, 32, 1, [
        pane('white', 'M-4 -5C-12 -13 -8 -28 8 -30L6 -19C0 -17 0 -10 4 -5Z', { tone: 1.15 }),
        pane('teal', 'M8 -30C18 -31 27 -24 29 -13C22 -19 13 -21 6 -19Z', { tone: 1.6 }),
      ]),
    ),
    pane('gold', circle(32, 32, 6), { tone: 1.25 }),
  ],
  'skill/hold-ground': [
    pane('steel', 'M20 3H42L41 14H20Z', { tone: 1.2 }),
    pane('pale', 'M20 14H41L40 26C40 30 41 32 43 34L22 36C20 32 20 20 20 14Z', { tone: 1.05 }),
    pane('steel', 'M22 36L43 34C52 37 60 40 61 51H38C37 44 33 40 22 36Z', { tone: 1.25 }),
    pane('white', 'M22 36C33 40 37 44 38 51H15C15 45 18 40 22 36Z', { tone: 1 }),
    pane('gold', 'M3 52H32V62H9Z', { tone: 1 }),
    pane('straw', 'M32 52H61L56 62H32Z', { tone: 0.95 }),
  ],
  'skill/bandage': at(40, 32, 32, 1, [
    pane('straw', 'M-6 -20C-14 -20 -15 -31 -7 -32C-3 -36 5 -36 7 -31C15 -30 14 -20 6 -20Z', { tone: 1.1 }),
    pane('straw', 'M-6 20C-14 20 -15 31 -7 32C-3 36 5 36 7 31C15 30 14 20 6 20Z', { tone: 1.1 }),
    pane('white', 'M-9 -19L10 -21V-9L-10 -5Z', { tone: 1.15 }),
    pane('ruby', 'M-10 -5L10 -9V3L-10 7Z', { tone: 1.2 }),
    pane('white', 'M-10 7L10 3V18L-9 20Z', { tone: 1.05 }),
  ]),
  'skill/guard': [...at(0, 32, 32, 1.16, SHIELD(1)), pane('gold', turn(0, 32, 32, path('M-3.400 -30H3.400V-7H14V-.5H3.400V31H-3.400V-.5H-14V-7H-3.400Z')), { tone: 1.2 })],
  'skill/dodge': [
    pane('teal', 'M2 16C14 10 22 12 30 18L26 27C18 21 10 21 0 26Z', { tone: 1.5 }),
    pane('green', 'M0 36C10 31 18 33 24 38L20 46C14 42 8 42 1 46Z', { tone: 1.7 }),
    pane('gold', 'M33 17C42 14 49 20 47 28L39 39L27 33Z', { tone: 1.15 }),
    pane('straw', 'M27 33L39 39L35 47L17 60L9 55L25 43Z', { tone: 1.05 }),
    pane('gold', 'M39 39L52 48L50 62H41L42 51L35 47Z', { tone: 1.1 }),
    pane('straw', 'M47 24L61 32L57 39L44 32Z', { tone: 1 }),
    pane('flesh', circle(48, 9.5, 8), { tone: 1.2 }),
  ],
  'item/healing-potion': [
    pane('white', 'M25 12H39V24H25Z', { tone: 1 }),
    pane('pale', 'M25 24H39C48 27 54 34 55 41H9C10 34 16 27 25 24Z', { tone: 1.1 }),
    pane('ruby', 'M9 41H32V62C18 62 8 54 9 41Z', { tone: 1.3 }),
    pane('ruby', 'M32 41H55C56 54 46 62 32 62Z', { tone: 1 }),
    pane('gold', 'M22 3H42V12H22Z', { tone: 1.1 }),
  ],
  'item/elixir-none': [
    pane('earth', 'M25 2H39V11H25Z', { tone: 1.2 }),
    pane('pale', 'M26 11H38V25H26Z', { tone: 0.9 }),
    pane('slate', 'M26 25H38C43 28 45 32 45 37V46H19V37C19 32 21 28 26 25Z', { tone: 1.2 }),
    pane('slate', 'M19 46H45V57C45 61 43 62 40 62H24C21 62 19 61 19 57Z', { tone: 0.8 }),
  ],
  'item/axe': [
    pane('earth', 'M25 2H33V9H25Z', { tone: 1.5 }),
    pane('earth', 'M25 28H33L35 62H26Z', { tone: 1.5 }),
    pane('steel', 'M21 9H40L42 28H21Z', { tone: 1.1 }),
    pane('white', 'M40 9C47 8 53 5 58 1C63 14 62 32 54 45C51 36 47 30 42 28Z', { tone: 1.2 }),
  ],
  'effect/head-wound': [
    pane('straw', 'M56 30C56 42 50 46 46 48V61H20V50C12 46 8 40 8 30C8 14 18 3 32 3S56 14 56 30Z', { tone: 1.15 }),
    pane('soot', '<circle cx="22" cy="34" r="7.500"/>'),
    pane('soot', '<circle cx="42" cy="34" r="7.500"/>'),
    pane('ruby', 'M32 0L46 9L40 15L48 25L33 18L36 11L28 7Z', { tone: 1.4 }),
  ],
};
for (const [name, panes] of Object.entries(ICONS)) add(`icon/${name}`, 128, 128, { box: '-1 -1 66 66', panes, lead: 2.3, sun: [0.5, 0.4, 1.1], bright: 1 }, 64);

/* ---- a slot: a lancet of quarries ---- */
const LANCET = (i = 0) => path(`M${2 + i} ${158 - i}V${58}C${2 + i} ${34 + i * 0.4} ${22 + i * 0.5} ${15 + i} ${50} ${1.500 + i * 1.3}C${78 - i * 0.5} ${15 + i} ${98 - i} ${34 + i * 0.4} ${98 - i} ${58}V${158 - i}Z`);
const rim = (shape, inner) => `<g>${shape}</g><g fill="#000">${inner}</g>`;
for (const [name, of, seed] of [['blue', ['cobalt', 'cobalt', 'night', 'slate'], 3], ['green', ['green', 'teal', 'green', 'night'], 5], ['violet', ['violet', 'night', 'wine', 'violet'], 8]])
  add(`slot/${name}`, 200, 320, { box: '0 0 100 160', ground: { shapes: LANCET(2), of, size: [21, 33] }, panes: [], lead: 1.7, edge: { shapes: rim(LANCET(0), LANCET(4.2)) }, seed, sun: [0.5, 0.34, 0.95], bright: 0.6 }, 96);
const rand = random(12);
const crack = (x, y, a, long, w) => {
  let d = `M${x} ${y}`;
  for (let i = 0; i < 6; i++) {
    a += (rand() - 0.5) * 0.9;
    x += (Math.cos(a) * long) / 6;
    y += (Math.sin(a) * long) / 6;
    d += `L${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w}"/>`;
};
PICTURES['slot/crack'] = {
  svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 160"><g stroke-linejoin="bevel" stroke-linecap="round">${['#1a0205', '#ffe6dc'].map((c, k) => `<g transform="translate(${k ? 0 : 1.2} ${k ? 0 : 1.4})">${[0.3, 1.3, 2.2, 3.1, 4, 4.9, 5.7].map((a, i) => crack(52, 62, a, 60 + ((i * 17) % 34), k ? 1.5 : 2.6)).join('').replaceAll('#fff', c)}</g>`).join('')}</g></svg>`,
};

/* ---- health and energy: a rose ---- */
const petal = (i, r0, r1, lobe = 0, gap = 0) => arc(r0, (a) => r1 + lobe * Math.sin((((a - i * 18) % 18) / 18) * Math.PI), i * 18 + gap - 90, (i + 1) * 18 - gap - 90, 110, 110).replaceAll('NaN', '0');
const petals = (of, r0, r1, lobe) =>
  Array.from({ length: 20 }, (_, i) => {
    const a0 = i * 18 - 90;
    const steps = 8;
    const p = (r, a) => `${(110 + r * Math.cos((a * Math.PI) / 180)).toFixed(2)} ${(110 + r * Math.sin((a * Math.PI) / 180)).toFixed(2)}`;
    const outer = Array.from({ length: steps + 1 }, (_, k) => p(r1 + lobe * Math.sin((k / steps) * Math.PI), a0 + (18 * k) / steps));
    const inner = Array.from({ length: 4 }, (_, k) => p(r0, a0 + 18 - 6 * k));
    return pane(of[(i * 7) % of.length], `M${[...outer, ...inner].join('L')}Z`, { tone: 0.95 + ((i * 37) % 11) / 22 });
  });
const boss = [pane('night', circle(110, 110, 47), { tone: 0.35 })];
const ROSE = { box: '0 0 220 220', lead: 3.2, sun: [0.5, 0.5, 1.6], bright: 0.92 };
add('bar/rose-health', 440, 440, { ...ROSE, panes: petals(['ruby', 'ruby', 'wine', 'ruby', 'flame'], 68, 99, 8) }, 96);
add('bar/rose-energy', 440, 440, { ...ROSE, panes: petals(['straw', 'gold', 'straw', 'white'], 50, 66, 0) }, 64);
/** What is left in the lead when a pane has fallen out. */
const shards = (r0, r1, seed) => {
  const r = random(seed);
  return Array.from({ length: 20 }, (_, i) => {
    const a = i * 18 - 90;
    const p = (q, d) => `${(110 + q * Math.cos(((a + d) * Math.PI) / 180)).toFixed(1)} ${(110 + q * Math.sin(((a + d) * Math.PI) / 180)).toFixed(1)}`;
    const k = r1 - r0;
    return path(`M${p(r0 + 2, 1.5)}L${p(r0 + 2, 16.5)}L${p(r0 + k * (0.2 + r() * 0.3), 14 + r() * 2)}L${p(r0 + k * (0.7 + r() * 0.3), 12 + r() * 4)}L${p(r1 - k * 0.3 * r(), 9 + r() * 5)}L${p(r0 + k * (0.45 + r() * 0.3), 5 + r() * 4)}L${p(r1 - k * 0.1, 1.5 + r() * 4)}L${p(r0 + k * 0.4, 1.8)}Z`);
  }).join('');
};
add('bar/rose-gone', 440, 440, { ...ROSE, panes: [...petals(['wine'], 68, 99, 8), ...petals(['earth'], 50, 66, 0), ...boss], holes: shards(68, 101, 4) + shards(50, 66, 9), bright: 0.32 }, 48);

/* ---- the band with a name, tags, the foe's bar ---- */
const quarry = (x0, x1, y0, y1, of, tone, j) => pane(of, `M${x0} ${y0}L${x1 + j} ${y0}L${x1 - j} ${y1}L${x0} ${y1}Z`, { tone });
add('panel/band', 200, 88, { box: '0 0 100 44', panes: [pane('straw', 'M2 2H98V42H2Z', { tone: 0.72 })], lead: 3, bright: 0.98, sun: [0.5, 0.5, 1.6] }, 64);
add('panel/band-dark', 200, 88, { box: '0 0 100 44', panes: [pane('earth', 'M2 2H98V42H2Z', { tone: 0.42 })], lead: 3, sun: [0.5, 0.5, 1.6] }, 32);
add('panel/band-red', 200, 88, { box: '0 0 100 44', panes: [pane('wine', 'M2 2H98V42H2Z', { tone: 1.05 })], lead: 3, sun: [0.5, 0.5, 1.6] }, 48);
add('panel/tag', 256, 80, {
  box: '0 0 128 40',
  panes: [pane('ruby', 'M2 20L12 3H24V37H12Z', { tone: 1.1 }), pane('ruby', 'M126 20L116 3H104V37H116Z', { tone: 1.1 }), pane('soot', 'M24 3H104V37H24Z', { tone: 0.6 })],
  lead: 2.6,
}, 64);

/* ---- the title: three lancets, a figure in each ---- */
const flip = (list) => list.map((p) => ({ ...p, tone: (p.tone ?? 1) * 0.86, shapes: `<g transform="translate(200 0) scale(-1 1)">${p.shapes}</g>` }));
const both = (...list) => [...list, ...flip(list)];
const ring = (r0, r1, n, of, cx = 100, cy = 92) =>
  Array.from({ length: n }, (_, i) => pane(of[i % of.length], arc(r0, r1, (i * 360) / n - 90, ((i + 1) * 360) / n - 90, cx, cy), { tone: 1 + ((i * 5) % 7) / 24 }));
const FIGURES = {
  warrior: {
    ground: ['cobalt', 'night', 'cobalt', 'slate'],
    panes: [
      pane('ruby', circle(100, 92, 42), { tone: 0.75 }),
      ...ring(40, 54, 14, ['gold', 'straw']),
      ...both(
        pane('ruby', 'M64 156L36 196L30 276L62 270L72 176Z', { tone: 1 }),
        pane('wine', 'M30 276L22 362L40 350L52 376L66 356L62 270Z', { tone: 1.25 }),
        pane('steel', 'M68 262L98 266V328H72Z', { tone: 0.95 }),
        pane('pale', 'M72 328H97L94 384H74Z', { tone: 0.9 }),
        pane('slate', 'M74 384H96V400H54Z', { tone: 1.3 }),
        pane('slate', 'M70 214L100 220V268L64 260Z', { tone: 1.25 }),
        pane('gold', 'M70 200L100 206V221L68 215Z', { tone: 0.95 }),
        pane('steel', 'M74 152L100 162V208L70 201L64 172Z', { tone: 1.1 }),
        pane('pale', 'M74 150C54 146 40 158 38 180L58 190L74 172Z', { tone: 1 }),
        pane('steel', 'M38 180L58 190L54 226L38 222Z', { tone: 0.9 }),
        pane('steel', 'M100 44C82 56 72 76 71 100L70 124L84 130L100 152Z', { tone: 1.22 }),
        pane('soot', 'M75 102L98 111V120L76 112Z', { lead: 1.6 }),
      ),
      ...at(3, 38, 236, 1.3, SWORD(116)),
      pane('pale', circle(39, 252, 10), { tone: 1 }),
      ...at(5, 138, 276, 2, SHIELD(1)),
      ...at(5, 138, 276, 2, [pane('gold', 'M-2.600 -27H2.600V-8H12V-3H2.600V28H-2.600V-3H-12V-8H-2.600Z', { tone: 1.05 })]),
    ],
  },
  rogue: {
    ground: ['violet', 'night', 'night', 'wine'],
    panes: [
      pane('night', circle(100, 92, 42), { tone: 0.8 }),
      ...ring(40, 54, 14, ['pale', 'steel']),
      ...both(
        pane('earth', 'M76 340H97L95 384H74Z', { tone: 1 }),
        pane('earth', 'M74 384H96V400H54Z', { tone: 0.75 }),
        pane('slate', 'M72 292H100V342H75Z', { tone: 1 }),
        pane('wine', 'M78 238H100V296H68Z', { tone: 1.05 }),
        pane('gold', 'M78 226H100V240H76Z', { tone: 0.9 }),
        pane('earth', 'M84 152H100V228H78L74 190Z', { tone: 1.1 }),
        pane('moss', 'M86 154C58 160 42 190 38 234L70 246L80 196Z', { tone: 1.05 }),
        pane('green', 'M38 234L26 330L44 322L56 372L70 330V246Z', { tone: 0.9 }),
        pane('green', 'M100 38C72 46 58 80 60 114C61 136 72 154 88 164L90 142C78 130 74 104 84 86C89 78 94 74 100 72Z', { tone: 1.1 }),
      ),
      pane('soot', 'M100 72C112 74 124 88 124 106L100 112L76 106C76 88 88 74 100 72Z', { tone: 1.6 }),
      pane('flesh', 'M76 106L100 112L124 106L122 118L100 124L78 118Z', { tone: 0.8 }),
      pane('wine', 'M78 118L100 124L122 118C120 132 112 143 100 150C88 143 80 132 78 118Z', { tone: 1.1 }),
      pane('straw', 'M83 97L95 101L93 105L84 102Z', { lead: 1.2, tone: 1.4 }),
      pane('straw', 'M117 97L105 101L107 105L116 102Z', { lead: 1.2, tone: 1.4 }),
      ...at(-148, 62, 176, 1.25, SWORD(58)),
      ...at(148, 138, 176, 1.25, SWORD(58)),
      pane('flesh', circle(56, 170, 9)),
      pane('flesh', circle(144, 170, 9)),
    ],
  },
  hunter: {
    ground: ['teal', 'green', 'night', 'green'],
    panes: [
      pane('green', circle(100, 92, 42), { tone: 0.7 }),
      ...ring(40, 54, 14, ['straw', 'white']),
      ...[[126, 7], [135, 15], [143, 24]].flatMap(([x, a]) =>
        at(a, x, 160, 1, [pane('earth', 'M-2.500 0V-70H2.500V0Z', { tone: 1.6, lead: 1.6 }), pane('white', 'M0 -56L8 -64V-86L0 -80L-8 -86V-64Z', { tone: 1 })]),
      ),
      ...both(
        pane('earth', 'M76 336H97L95 384H74Z', { tone: 1.05 }),
        pane('earth', 'M74 384H96V400H54Z', { tone: 0.7 }),
        pane('moss', 'M72 290H100V338H75Z', { tone: 0.85 }),
        pane('green', 'M78 236H100V294H66Z', { tone: 1.15 }),
        pane('earth', 'M78 224H100V238H76Z', { tone: 1.5 }),
        pane('green', 'M84 152H100V226H78L74 190Z', { tone: 1.35 }),
        pane('earth', 'M86 154C58 160 44 186 40 226L68 240L80 196Z', { tone: 1.25 }),
        pane('earth', 'M40 226L30 316L62 330L68 240Z', { tone: 0.9 }),
        pane('flame', 'M100 40C76 44 62 76 64 112C65 132 74 148 88 158L90 140C80 126 76 104 84 88H100Z', { tone: 0.72 }),
      ),
      pane('flame', 'M84 86H116C121 92 123 98 122 106L100 114L78 106C77 98 79 92 84 86Z', { tone: 0.5 }),
      pane('flesh', 'M80 107L100 114L120 107L117 122H83Z', { tone: 0.85 }),
      pane('earth', 'M82 119L94 121L100 117L106 121L118 119C118 136 110 148 100 158C90 148 82 136 82 119Z', { tone: 1.2 }),
      ...[0, 1, 2, 3, 4].map((i) => pane(['gold', 'straw'][i % 2], arc(136, 146, 124 + i * 22.4, 146.400 + i * 22.4, 156, 232), { tone: 1 })),
      pane('white', 'M71 114H74.500L77 350H73.500Z', { lead: 1.4, tone: 1 }),
      pane('flesh', circle(22, 226, 9.5)),
      ...at(62, 116, 262, 1, [
        pane('earth', 'M-6 -34H6V44L10 62H-6Z', { tone: 1.7 }),
        pane('steel', 'M-46 -14C-34 -40 34 -40 46 -14L36 -12C26 -28 -26 -28 -36 -12Z', { tone: 1.2 }),
        pane('white', 'M0 -56L7 -40H-7Z', { tone: 1.1 }),
      ]),
      pane('flesh', circle(140, 250, 9.5)),
    ],
  },
};
const ARCH = (i = 0) => path(`M${3 + i} ${437 - i}V130C${3 + i} ${74 + i * 0.4} ${46 + i * 0.5} ${30 + i} 100 ${3 + i * 1.4}C${154 - i * 0.5} ${30 + i} ${197 - i} ${74 + i * 0.4} ${197 - i} 130V${437 - i}Z`);
/** Eyes and folds, painted on the glass before it was fired. */
const PAINT = {
  hunter: `<g fill="none" stroke="#fff" stroke-width="1.600" stroke-linecap="round">${path('M92 128L97 148M108 128L103 148M100 126V150M100 14V84M88 172L90 220M112 172L110 220M60 180L52 222M58 250L50 306M140 180L148 222M84 250L78 288M116 250L122 288')}</g>`,
  rogue: `<g fill="none" stroke="#fff" stroke-width="1.600" stroke-linecap="round">${path('M70 200L56 240M130 200L144 240M46 262L40 316M56 262L52 350M154 262L160 316M144 262L148 350M86 260L82 290M114 260L118 290')}</g>`,
  warrior: `<g fill="none" stroke="#fff" stroke-width="1.600" stroke-linecap="round">${path('M54 200L44 262M46 200L38 262M40 290L34 340M54 290L50 356M80 170L82 200M120 170L118 200M82 284V320M86 126L98 140M114 126L102 140')}</g>`,
};
/** Quarries that somebody has thrown a stone through. */
const HOLES = {
  warrior: 'M146 60L160 66L172 84L166 96L152 92L148 78L140 72ZM170 128L186 142L188 166L176 170L166 152Z',
  rogue: 'M20 130L34 142L30 166L18 172L12 152ZM168 300L184 312L188 344L176 356L164 330Z',
  hunter: 'M150 330L170 338L180 366L168 384L152 372L144 350ZM40 60L52 54L58 70L46 84L36 78Z',
};
for (const [name, { ground, panes }] of Object.entries(FIGURES))
  add(`title/${name}`, 320, 704, { box: '0 0 200 440', ground: { shapes: ARCH(4), of: ground, size: [30, 47] }, panes: [...panes, pane('straw', 'M8 400H192V433H8Z', { tone: 0.95 })], holes: path(HOLES[name]), paint: PAINT[name], lead: 2.7, edge: { shapes: rim(ARCH(0), ARCH(7)) }, sun: [0.5, 0.3, 1.5], bright: 0.82, seed: name.length }, 96);

/* ---- choices, buttons and the field ---- */
const bar = (of, tone, more = {}) => ({ box: '0 0 128 48', panes: [pane(of, 'M22 2H106V46H22Z', { tone }), pane(of, 'M2 24L14 2H22V46H14Z', { tone: tone * 0.75 }), pane(of, 'M126 24L114 2H106V46H114Z', { tone: tone * 0.75 })], lead: 2.8, sun: [0.5, 0.5, 1.6], ...more });
add('button/rest', 256, 96, bar('night', 0.7), 48);
add('button/hover', 256, 96, bar('cobalt', 1.25), 64);
add('button/main', 256, 96, bar('gold', 0.95), 64);
add('choice/rest', 128, 128, { box: '0 0 64 64', panes: [pane('slate', circle(32, 32, 29), { tone: 0.4 })], lead: 3 }, 32);
add('choice/chosen', 128, 128, { box: '0 0 64 64', panes: [...ring(20, 29, 8, ['ruby', 'gold'], 32, 32), pane('straw', circle(32, 32, 20), { tone: 1.15 })], lead: 2.6, sun: [0.5, 0.5, 1.6] }, 64);

const only = process.argv[2];
const { writeFileSync, mkdirSync } = await import('node:fs');
await Promise.all(
  Object.entries(PICTURES)
    .filter(([name]) => !only || name.includes(only))
    .map(async ([name, { w, h, colours, svg, ...more }], i) => {
      if (svg) {
        mkdirSync(`${OUT}${name}`.replace(/\/[^/]+$/, ''), { recursive: true });
        return writeFileSync(`${OUT}${name}.svg`, svg);
      }
      await png(await glass({ w, h, seed: 2 + i, ...more }), w, h, `${OUT}${name}.png`, colours);
    }),
);
