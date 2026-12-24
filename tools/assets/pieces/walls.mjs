// The 4 m walls: plain, with a niche and with a barred gate. All share their courses and the stones
// across their seams, so any of them may stand beside any other.

import { random } from './mesh.mjs';
import { courseAt, mortar, voussoirs, wallCourses } from './masonry.mjs';
import { extrude, stone, tube } from './shapes.mjs';

/** The module is 2 x 4 x 1 m. The mortar behind the stones fills it up to here. */
const CORE = { low: -0.44, high: 0.44, top: 3.965 };

const wall = (seed, options) => (mesh) => {
  wallCourses(mesh, random(seed), options);
  mortar(mesh, [-1, 0, CORE.low], [1, CORE.top, CORE.high]);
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
}

/** Where the bars of the gate stand, and how near the front, so that nobody can step into its arch. */
const BARS = [-0.5, -0.3, -0.1, 0.1, 0.3, 0.5];
const BARS_AT = 0.36;
/** How high the arch is above x, for an opening of 0.6 m to either side that springs at 2 m. */
const archAt = (x) => 2 + Math.sqrt(0.36 - x * x);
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
    tube(mesh, 'iron', [[x, 0, BARS_AT], [x, top / 2, BARS_AT], [x, top, BARS_AT]], 0.028, 8);
  }
  const rails = [0.28, 1.9];
  for (const y of rails) {
    stone(mesh, 'iron', { min: [-0.62, y - 0.03, BARS_AT - 0.04], max: [0.62, y + 0.03, BARS_AT + 0.04], bevel: 0.008 });
    for (const x of BARS) {
      tube(mesh, 'iron', [[x, y, BARS_AT + 0.035], [x, y, BARS_AT + 0.06]], [0.018, 0.008], 6);
    }
  }
}

/** A course that is still there from seam to seam. */
const WHOLE = [-1, 1];

/**
 * A wall that has fallen, down to what `stands`: for each course from the floor up, the stretch of x
 * that is left. Its boxes in content/pieces/ follow the same steps.
 */
const ruin = (seed, stands) => (mesh) => {
  const next = random(seed);
  const [first, last] = [courseAt(0), courseAt(stands.length)];
  wallCourses(mesh, next, {
    proud: 0.04,
    split: (course) =>
      stands[course] ? [{ x: stands[course], above: stands[course + 1] ?? [0, 0] }] : [],
  });
  stands.forEach(([from, to], course) => {
    const inner = (end) => (Math.abs(end) === 1 ? end : end * 0.98);
    mortar(
      mesh,
      [inner(from) + (from === -1 ? 0 : 0.03), Math.max(first, courseAt(course) - 0.12), CORE.low],
      [inner(to) - (to === 1 ? 0 : 0.03), Math.min(last, courseAt(course + 1)) - 0.1, CORE.high],
      'worn',
    );
  });
};

export const WALLS = [
  { id: 'wall-a', build: wall(11) },
  {
    id: 'wall-b',
    // Three stones of one face have broken away.
    build: wall(23, { missing: [[6, 0.15], [2, -0.3], [3, 0.35]] }),
  },
  { id: 'wall-c', build: wall(37, { proud: 0.045 }) },
  {
    id: 'wall-ruin',
    // From the full height at one end down to 1.6 m at the other.
    build: ruin(131, [
      WHOLE,
      WHOLE,
      WHOLE,
      WHOLE,
      [-1, 0.72],
      [-1, 0.5],
      [-1, 0.16],
      [-1, 0.05],
      [-1, -0.38],
      [-1, -0.62],
    ]),
  },
  // Three stubs. They follow each other from high to low, so that the top of a ruin rolls.
  { id: 'wall-low-a', build: ruin(151, [WHOLE, WHOLE, WHOLE, [-1, 0.25]]) },
  { id: 'wall-low-b', build: ruin(173, [WHOLE, WHOLE, [-1, -0.3]]) },
  { id: 'wall-low-c', build: ruin(179, [WHOLE, WHOLE, [-0.1, 0.5]]) },
  { id: 'niche', build: niche },
  { id: 'gate', build: gate },
];
