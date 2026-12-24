// The 4 m walls: plain, with a niche and with a barred gate. All share their courses and the stones
// across their seams, so any of them may stand beside any other.

import { random } from './mesh.mjs';
import { archBoxes, mortar, voussoirs, wallCourses } from './masonry.mjs';
import { extrude, stone, tube } from './shapes.mjs';

/** The module is 2 x 4 x 1 m. Its boxes reach 5 cm past it into neighbours and the floor. */
const SOLID = [{ min: [-1.05, -0.05, -0.5], max: [1.05, 4.05, 0.5] }];
const CORE = { low: -0.44, high: 0.44, top: 3.965 };

const wall = (seed, options) => (mesh) => {
  wallCourses(mesh, random(seed), options);
  mortar(mesh, [-1, 0, CORE.low], [1, CORE.top, CORE.high]);
  return SOLID;
};

/**
 * The wall around an arched opening whose jambs stand at x = ±`half` and whose arch springs at 2 m.
 * Courses below `first` stand under the opening.
 */
function around(mesh, next, { half, ring, first, leaf }) {
  const outer = half + ring;
  const beside = outer + 0.02;
  const back = leaf === undefined ? [] : [{ x: [-1, 1], z: [-0.5, leaf], faces: ['+z'] }];
  const front = leaf === undefined ? undefined : [leaf, 0.5];
  wallCourses(mesh, next, {
    split: (course) => {
      if (course === first - 1) return [{ x: [-1, 1], faces: ['+y'] }];
      if (course < first || course > 6) return undefined;
      const jamb = course < 5 ? half : beside;
      const z = front && { z: front };
      return [{ x: [-1, -jamb], faces: ['+x'], ...z }, { x: [jamb, 1], faces: ['-x'], ...z }, ...back];
    },
  });
  // The bricks between the arch and the courses above it.
  const arc = Array.from({ length: 15 }, (_, i) => {
    const angle = Math.PI * (1 - i / 14);
    return [(outer - 0.02) * Math.cos(angle), 2 + (outer - 0.02) * Math.sin(angle)];
  });
  const edge = beside + 0.03;
  extrude(
    mesh,
    'brick',
    [[-edge, 2], ...arc, [edge, 2], [edge, 2.82], [-edge, 2.82]],
    leaf ?? -0.485,
    0.485,
  );
  voussoirs(mesh, next, { spring: 2, inner: half, outer, count: 11, z0: leaf ?? -0.5, z1: 0.5 });
}

/** An arched recess, 0.9 m wide and 0.6 m deep, from 0.8 m to 2.45 m up. */
function niche(mesh) {
  const next = random(41);
  around(mesh, next, { half: 0.45, ring: 0.18, first: 2, leaf: -0.1 });
  mortar(mesh, [-1, 0, CORE.low], [1, CORE.top, -0.14]);
  mortar(mesh, [-1, 0, -0.14], [1, 0.76, CORE.high]);
  for (const side of [-1, 1]) {
    mortar(mesh, [Math.min(side, side * 0.49), 0.76, -0.14], [Math.max(side, side * 0.49), 2, CORE.high]);
    mortar(mesh, [Math.min(side, side * 0.69), 2, -0.14], [Math.max(side, side * 0.69), 2.8, CORE.high]);
  }
  mortar(mesh, [-1, 2.8, -0.14], [1, CORE.top, CORE.high]);
  return [
    { min: [-1.05, -0.05, -0.5], max: [1.05, 4.05, -0.1] },
    { min: [-1.05, -0.05, -0.15], max: [-0.45, 4.05, 0.5] },
    { min: [0.45, -0.05, -0.15], max: [1.05, 4.05, 0.5] },
    { min: [-0.5, -0.05, -0.15], max: [0.5, 0.8, 0.5] },
    { min: [-0.5, 2.45, -0.15], max: [0.5, 4.05, 0.5] },
    ...archBoxes(2, 0.45, 4, -0.15, 0.5),
  ];
}

/** Where the bars of the gate stand. */
const BARS = [-0.5, -0.3, -0.1, 0.1, 0.3, 0.5];
/** How high the arch is above x, for an opening of 0.6 m to either side that springs at 2 m. */
const archAt = (x) => 2 + Math.sqrt(0.36 - x * x);
/**
 * The stone of the arch below its crown, as a step on each side: from `x` out into the jamb, `from`
 * that height up. A step covers a bar's box wholly or stands clear of it.
 */
const HAUNCHES = [
  { x: 0.465, from: 2.28 },
  { x: 0.265, from: 2.47 },
];
const CROWN = 2.6;
/** The box of a bar ends 5 cm inside the stone above it. */
const barTop = (bar) => (HAUNCHES.find(({ x }) => Math.abs(bar) >= x)?.from ?? CROWN) + 0.05;

/** A 1.2 m arched opening through the wall, closed by iron bars. */
function gate(mesh) {
  const next = random(53);
  around(mesh, next, { half: 0.6, ring: 0.18, first: 0 });
  for (const side of [-1, 1]) {
    mortar(mesh, [Math.min(side, side * 0.64), 0, CORE.low], [Math.max(side, side * 0.64), 2, CORE.high]);
    mortar(mesh, [Math.min(side, side * 0.84), 2, CORE.low], [Math.max(side, side * 0.84), 2.8, CORE.high]);
  }
  mortar(mesh, [-1, 2.8, CORE.low], [1, CORE.top, CORE.high]);
  for (const x of BARS) {
    const top = archAt(x) + 0.03;
    tube(mesh, 'iron', [[x, 0, 0], [x, top / 2, 0], [x, top, 0]], 0.028, 8);
  }
  const rails = [0.28, 1.9];
  for (const y of rails) {
    stone(mesh, 'iron', { min: [-0.62, y - 0.03, -0.04], max: [0.62, y + 0.03, 0.04], bevel: 0.008 });
    for (const x of BARS) {
      tube(mesh, 'iron', [[x, y, 0.035], [x, y, 0.06]], [0.018, 0.008], 6);
    }
  }
  return [
    { min: [-1.05, -0.05, -0.5], max: [-0.6, 4.05, 0.5] },
    { min: [0.6, -0.05, -0.5], max: [1.05, 4.05, 0.5] },
    { min: [-0.65, CROWN, -0.5], max: [0.65, 4.05, 0.5] },
    ...HAUNCHES.flatMap(({ x, from }) => [
      { min: [-0.65, from, -0.5], max: [-x, CROWN + 0.05, 0.5] },
      { min: [x, from, -0.5], max: [0.65, CROWN + 0.05, 0.5] },
    ]),
    ...BARS.map((x) => ({ min: [x - 0.035, -0.05, -0.035], max: [x + 0.035, barTop(x), 0.035] })),
    ...rails.map((y) => ({ min: [-0.65, y - 0.035, -0.045], max: [0.65, y + 0.035, 0.065] })),
  ];
}

export const WALLS = [
  { id: 'wall-a', fades: true, build: wall(11) },
  {
    id: 'wall-b',
    fades: true,
    // Three stones of one face have broken away.
    build: wall(23, { missing: [[6, 0.15], [2, -0.3], [3, 0.35]] }),
  },
  { id: 'wall-c', fades: true, build: wall(37, { proud: 0.045 }) },
  { id: 'niche', fades: true, build: niche },
  { id: 'gate', fades: true, build: gate },
];
