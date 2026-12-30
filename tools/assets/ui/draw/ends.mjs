// The heads of the end screen: one wide window, three times. A great word stands in the middle, so
// nothing there is bright.
import { random } from './raster.mjs';
import { arc, mirrored, pane, path, polar } from './shapes.mjs';

const arch = (i) =>
  path(
    `M${12 + i} 100V${54 + i * 0.2}C${12 + i} ${30 + i} ${62 + i} ${13 + i} 160 ${3 + i}C${258 - i} ${13 + i} ${308 - i} ${30 + i} ${308 - i} ${54 + i * 0.2}V100Z`,
  );
const end = (seed, more) => ({
  w: 640,
  h: 200,
  box: '0 0 320 100',
  mask: arch(0),
  edge: { shapes: `${arch(0)}<g fill="#000">${arch(4)}</g>` },
  lead: 2,
  quality: 70,
  rough: 0.6,
  sun: [0.5, 0.5, 1.2],
  seed,
  ...more,
});

/** The lattice of the window: `each` is given the middle of every quarry, and three chances. */
const quarries = (seed, wide, high, each) => {
  const chance = random(seed);
  for (let j = 0; j * high <= 260; j++)
    for (let i = 0; i * wide <= 340; i++) {
      const x = i * wide + (j % 2) * (wide / 2);
      const y = (j * high) / 2 - 20;
      const [l, r, t, b] = [x - wide / 2, x + wide / 2, y - high / 2, y + high / 2];
      each(x, y, `M${x} ${t}L${r} ${y}L${x} ${b}L${l} ${y}Z`, [chance(), chance(), chance()]);
    }
};
const pick = (of, chance) => of[Math.floor(chance * of.length)];

/** What is left of a quarry: a ring of shards round this hole. */
const jagged = (x, y, a, b, c) => {
  const points = Array.from({ length: 9 }, (_, i) => {
    const deg = i * 40 + 25 * a;
    const most = 8.5 + 6 * Math.abs(Math.sin((deg * Math.PI) / 180)) ** 3;
    const share = i % 2 ? 0.4 + 0.3 * b : 0.75 + 0.2 * ((c * i * 7) % 1);
    return polar(x, y, most * share, deg, 1);
  });
  return `M${points.join('L')}Z`;
};
/** The glass has fallen out of the middle, and shards are left in the lead round it. */
const death = () => {
  const panes = [pane('soot', arch(1), 0.2, 0)];
  const holes = [];
  quarries(7, 20, 31, (x, y, quarry, [a, b, c]) => {
    const far = Math.hypot((x - 160) / 132, (y - 60) / 42);
    if (far < 0.86) {
      holes.push(quarry);
      return;
    }
    panes.push(pane(pick(['wine', 'ruby', 'night', 'wine', 'slate'], a), quarry, 0.55 + 0.6 * b));
    if (far <= 1.12 && y <= 100 && c <= 0.75) holes.push(jagged(x, y, a, b, c));
  });
  return { panes, holes: path(holes.join('')) };
};

/** A lancet in the middle stands open: the day comes in over dark hills. */
const LANCET = 'M124 101V46C124 29 144 14 160 5C176 14 196 29 196 46V101Z';
const beyond = (d) =>
  `<clipPath id="lancet"><path d="${LANCET}"/></clipPath><path clip-path="url(#lancet)" d="${d}"/>`;
const escape = () => {
  const panes = [];
  quarries(9, 32, 48, (x, y, quarry, [a, b]) => {
    const near = Math.max(0, 1 - Math.hypot((x - 160) / 150, (y - 14) / 44));
    const of = pick(['cobalt', 'night', 'teal', 'cobalt', 'night'], a);
    panes.push(pane(of, quarry, 0.28 + 0.12 * b + near));
  });
  const sky = ['cobalt', 'pale', 'white', 'straw', 'straw', 'white', 'pale', 'cobalt'].map(
    (of, i) =>
      pane(of, beyond(arc(0, 70, 180 + i * 22.5, 202.5 + i * 22.5, 160, 45)), i % 7 ? 1 : 1.9),
  );
  const land = [
    pane('gold', beyond('M149 45A11 11 0 0 1 171 45Z'), 1.25),
    pane('teal', beyond('M120 46C136 40 150 44 166 42S190 44 200 47V101H120Z'), 0.55),
    pane('green', beyond('M120 60C140 54 160 60 174 70S190 82 200 84V101H120Z'), 0.42),
    pane('moss', beyond('M120 92C144 96 168 90 200 74V101H120Z'), 0.5),
  ];
  const leaf = [
    pane('cobalt', 'M124 46C119 29 112 17 104 9V54H124Z', 1.2),
    pane('night', 'M124 54H104V104H124Z', 0.6),
  ];
  return {
    panes: [...panes, ...sky, ...land, ...leaf, ...mirrored(320, leaf)],
    rough: 0.4,
    quality: 65,
  };
};

/** A glory: rays of gold round a half-round of dark glass. */
const victory = () => {
  const at = (k, deg) => {
    const a = (deg * Math.PI) / 180;
    return `${(160 - k * 172 * Math.cos(a)).toFixed(1)} ${(104 - k * 100 * Math.sin(a)).toFixed(1)}`;
  };
  const span = (from, to, a0, a1) =>
    `M${at(from, a0)}L${at(to, a0)}L${at(to, a1)}L${at(from, a1)}Z`;
  const night = Array.from({ length: 8 }, (_, i) =>
    pane(i % 2 ? 'cobalt' : 'night', span(0.5, 1.6, i * 22.5, i * 22.5 + 22.5), i % 2 ? 0.7 : 1.2),
  );
  const rays = Array.from({ length: 17 }, (_, i) => {
    const deg = (i * 180) / 16;
    const [of, tip, half] = i % 2 ? ['flame', 0.94, 3] : ['gold', 1.12, 4.4];
    return pane(of, `M${at(0.76, deg - half)}L${at(tip, deg)}L${at(0.76, deg + half)}Z`, 1.15);
  });
  const halo = Array.from({ length: 20 }, (_, i) =>
    pane(i % 2 ? 'straw' : 'gold', span(0.7, 0.78, i * 9, i * 9 + 9), 0.85),
  );
  const dark = '<ellipse cx="160" cy="104" rx="121" ry="71"/>';
  return { panes: [...night, ...rays, ...halo, pane('night', dark, 0.2)] };
};

export const ENDS = {
  'end/death': end(111, death()),
  'end/escape': end(112, escape()),
  'end/victory': end(113, victory()),
};
