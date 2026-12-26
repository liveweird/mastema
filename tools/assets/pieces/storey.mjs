// The kit of a storey, from which dungeons are built (docs/design/look.md): walls of six courses
// under a coping, corners, low walls, the four flights of a stair and the edge of a floor. The foot of each wall goes
// down to 0.3 m below the floor and covers the floor's rim from outside. The walls share their
// courses and the stones across their seams with each other, as the walls of 4 m do.

import { limb, skull } from './bones.mjs';
import { slab } from './furniture.mjs';
import { Mesh, place, random } from './mesh.mjs';
import { block, courseAt, GAP, mortar, rubbleCore, wallCourses } from './masonry.mjs';
import { stone } from './shapes.mjs';

/** How far below the floor a wall or a stair goes, as the box of a floor does. */
const FOOT = -0.3;
const SIDES = ['+x', '-x', '+z', '-z'];
/**
 * How far the mortar ends short of the ends of the stones, at x = -1 and 1. The stones are rough by
 * 12 mm, so less would let it through wherever an end of a wall shows, as a flat patch.
 */
const RECESS = 0.02;
/**
 * The top of the coping, and how much the cap of a corner stands over it. Both are flat: the lights
 * are below them, so whatever leans, or stands up as a lip, catches light on an unlit top.
 */
const COPING = { top: 2.63, under: 0.002 };

/** The course under the floor, from x0 to x1 and `half` thick either way: two stones with one joint. */
function foot(mesh, next, [x0, x1], half) {
  const joint = x0 + (x1 - x0) * (0.35 + next() * 0.3);
  for (const [left, right] of [
    [x0, joint - GAP / 2],
    [joint + GAP / 2, x1],
  ]) {
    block(mesh, [left, FOOT, -half], [right, -0.004, half], next, { faces: SIDES, chip: 0.04 });
  }
}

/**
 * The stones that close a wall of a storey, a little darker on top, where weather has had them. They
 * are a shade thinner than the wall and end 2 cm under its box, so that a corner stands over them.
 * They lie flush and at one height, for every open joint of a top that no light reaches shows as a
 * bright scratch.
 */
function coping(mesh, next, from) {
  const joints = [-1, -0.36 + next() * 0.16, 0.24 + next() * 0.16, 1];
  for (let i = 0; i + 1 < joints.length; i++) {
    // The ends of the wall show where it is higher than what stands beside it.
    const ends = [i === 0 && '-x', i + 2 === joints.length && '+x'].filter(Boolean);
    block(mesh, [joints[i], from + GAP / 2, -0.49], [joints[i + 1], COPING.top, 0.49], next, {
      faces: ['+z', '-z', '+y', ...ends],
      open: ['-x', '+x'],
      cells: [2, 1, 2],
      top: 'worn',
      rough: 0,
      chip: 0,
    });
  }
}

/** How high the broken stones of a low wall still stand, from -x to +x, in two ways. */
const BROKEN = [
  [0.995, 0.92, 0.98, 0.91],
  [0.91, 0.995, 0.915, 0.97],
];

/**
 * The top of a low wall: the stones of a third course as far as they are still there, like the top of
 * a ruin. A whole coping would look like a kerb, for the camera sees hardly more of a low wall than
 * its top.
 */
function brokenTop(mesh, next, from, heights) {
  const joints = [-1, -0.52 + next() * 0.1, -0.04 + next() * 0.1, 0.46 + next() * 0.1, 1];
  heights.forEach((top, i) => {
    const [a, b] = [joints[i], joints[i + 1]];
    const left = a === -1 ? a : a + GAP;
    const right = b === 1 ? b : b - GAP;
    rubbleCore(mesh, next, [left, from + GAP / 2, -0.49], [right, top, 0.49], [...SIDES, '+y']);
  });
}

/** A module of 2 m of a wall of a storey: the foot, its six courses and the coping. */
function module(mesh, next, { missing, split = () => undefined }) {
  foot(mesh, next, [-1, 1], 0.495);
  wallCourses(mesh, next, {
    split: (course) => (course < 6 ? (split(course) ?? [{ x: [-1, 1] }]) : []),
    missing,
  });
  coping(mesh, next, courseAt(6));
}

/** A wall of a storey, to 2.65 m: its stones and the mortar behind them. */
const wall = (seed, missing) => (mesh) => {
  module(mesh, random(seed), { missing });
  mortar(mesh, [-1 + RECESS, FOOT, -0.44], [1 - RECESS, 2.56, 0.44]);
};

/** A low wall, which the camera looks over: two courses and a broken top, to 1 m. */
const low = (seed, heights) => (mesh) => {
  const next = random(seed);
  foot(mesh, next, [-1, 1], 0.495);
  wallCourses(mesh, next, { split: (course) => (course < 2 ? [{ x: [-1, 1] }] : []) });
  brokenTop(mesh, next, courseAt(2), heights);
  // Over the core of the box, which would show between the broken stones.
  mortar(mesh, [-1 + RECESS, FOOT, -0.44], [1 - RECESS, 0.86, 0.44], 'worn');
};

/**
 * A block of 1.1 m square where two walls meet: large stones that bond in both directions, one course
 * to each course of the walls, and a cap that stands a little over their coping.
 */
const corner = (seed, count, top, finish) => (mesh) => {
  const next = random(seed);
  const half = 0.53;
  block(mesh, [-0.545, FOOT, -0.545], [0.545, -0.004, 0.545], next, { faces: SIDES, chip: 0.04 });
  for (let course = 0; course < count; course++) {
    const from = courseAt(course) + (course === 0 ? 0 : GAP / 2);
    const to = courseAt(course + 1) - GAP / 2;
    const cut = (next() - 0.5) * 0.3;
    for (const [a, b] of [
      [-half, cut - GAP / 2],
      [cut + GAP / 2, half],
    ]) {
      const min = [-half, from, -half];
      const max = [half, to, half];
      // Every other course lies across the one below.
      [min[course % 2 ? 2 : 0], max[course % 2 ? 2 : 0]] = [a, b];
      block(mesh, min, max, next, { faces: SIDES, chip: 0.04 });
    }
  }
  block(mesh, [-0.55, courseAt(count) + GAP / 2, -0.55], [0.55, top, 0.55], next, {
    faces: [...SIDES, '+y'],
    cells: [3, 1, 3],
    top: 'worn',
    even: true,
    ...finish,
  });
  mortar(mesh, [-0.48, FOOT, -0.48], [0.48, top - 0.06, 0.48]);
};

/** How far to either side the niches of the loculus reach, and where their back stands. */
const NICHE = { half: 0.56, back: 0.375 };
/** The courses that have a niche: the second and the fourth. */
const NICHED = [1, 3];

/** A dressed stone from one side of a niche to the other: its sill or its head. */
function ledge(mesh, next, from, to) {
  block(mesh, [-NICHE.half - 0.06, from, 0.36], [NICHE.half + 0.06, to, 0.505], next, {
    material: 'dressed',
    even: true,
    cells: [3, 1, 1],
    chip: 0.02,
  });
}

/** A skull that looks out of its niche, its lowest point near `y`. */
function lookingOut(mesh, next, x, y) {
  const part = new Mesh();
  skull(part, [0, 0, 0]);
  place(mesh, part, { x: 82 + next() * 12, y: (next() - 0.5) * 36 }, [x, y + 0.13, 0.448]);
}

/**
 * A wall with burial niches, one above the other: each a long slot in the face towards +z, between a
 * sill and a head of dressed stone, with what is left of its dead against the dark.
 */
function loculus(mesh) {
  const next = random(311);
  const { half, back } = NICHE;
  module(mesh, next, {
    split: (course) =>
      NICHED.includes(course)
        ? [
            { x: [-1, -half], faces: ['+x'] },
            { x: [half, 1], faces: ['-x'] },
            // What lies behind the niche: only the back of the wall.
            { x: [-half, half], z: [-0.5, -0.36] },
          ]
        : undefined,
  });
  for (const course of NICHED) {
    const [from, to] = [courseAt(course), courseAt(course + 1)];
    ledge(mesh, next, from - 0.025, from + 0.04);
    ledge(mesh, next, to - 0.035, to + 0.02);
    // The back of the niche, black as the hole that it stands for.
    stone(mesh, 'coal', {
      min: [-half - 0.02, from, back - 0.02],
      max: [half + 0.02, to, back],
      bevel: 0.002,
      cells: [1, 1, 1],
      faces: ['+z'],
    });
  }
  const floorOf = (course) => courseAt(course) + 0.04;
  // Below, a skull at one end and the long bones beside it.
  lookingOut(mesh, next, -0.36, floorOf(1));
  for (let i = 0; i < 3; i++) {
    const y = floorOf(1) + 0.022 + i * 0.012;
    limb(mesh, [-0.2 + i * 0.05, y, 0.42 + i * 0.022], [0.42 - i * 0.04, y + 0.012, 0.45 - i * 0.02]);
  }
  // Above, two skulls close together at the other end.
  lookingOut(mesh, next, 0.38, floorOf(3));
  lookingOut(mesh, next, 0.17, floorOf(3));
  limb(mesh, [-0.46, floorOf(3) + 0.022, 0.45], [-0.08, floorOf(3) + 0.03, 0.43]);

  // The mortar leaves the niches open. Behind them it reaches past the core of the box, so that
  // nothing inside the core can be seen through a niche.
  mortar(mesh, [-1 + RECESS, FOOT, -0.44], [1 - RECESS, 2.56, back - 0.012]);
  // Only its face can be seen: the jambs, the sills and the heads cover its edges.
  const front = (min, max) => {
    mortar(mesh, [min[0], min[1], back - 0.04], [max[0], max[1], 0.44], undefined, ['+z']);
  };
  let from = FOOT;
  for (const course of NICHED) {
    front([-1, from], [1, courseAt(course) + 0.01]);
    for (const [left, right] of [
      [-1, -half - 0.02],
      [half + 0.02, 1],
    ]) {
      front([left, courseAt(course)], [right, courseAt(course + 1)]);
    }
    from = courseAt(course + 1) - 0.01;
  }
  front([-1, from], [1, 2.56]);
}

/** A tread of a stair, and how much each is higher than the one before. */
const TREAD = { run: 0.3, rise: 0.125, count: 6, half: 1.1 };
/** The height of a course of a stair's cheek: three risers, so that the flights share their joints. */
const CHEEK = 3 * TREAD.rise;

/** Cuts a run of a cheek from `a` to `b` into stones of up to 0.7 m and lays them on both sides. */
function cheekStones(mesh, next, [a, b], [from, to]) {
  const count = Math.max(1, Math.ceil((b - a) / 0.7));
  const joints = Array.from({ length: count + 1 }, (_, i) =>
    i === 0 || i === count ? a + ((b - a) * i) / count : a + ((b - a) * (i + next() * 0.3)) / count,
  );
  const flight = (TREAD.run * TREAD.count) / 2;
  for (let i = 0; i < count; i++) {
    // An end of the flight has no gap: the next flight carries on there.
    const left = joints[i] <= -flight ? joints[i] : joints[i] + GAP / 2;
    const right = joints[i + 1] >= flight ? joints[i + 1] : joints[i + 1] - GAP / 2;
    for (const side of [-1, 1]) {
      const [near, far] = [side * (TREAD.half - 0.1), side * (TREAD.half - 0.015)];
      block(mesh, [left, from, Math.min(near, far)], [right, to, Math.max(near, far)], next, {
        cells: [2, 1, 1],
        faces: [side > 0 ? '+z' : '-z'],
        chip: 0.02,
      });
    }
  }
}

/**
 * Flight `n` of a stair, from 1: six treads that rise towards -x from 0.75 (n - 1) over the floor,
 * solid from below it. Both sides are finished, so that the stair towards +x shows its cheek and,
 * turned, the one towards +z.
 */
const flight = (n) => (mesh) => {
  const next = random(401 + n);
  const { run, rise, count, half } = TREAD;
  const base = (n - 1) * count * rise;
  const end = (run * count) / 2;
  /** The front of tread `i` along x, and the height of its top. */
  const front = (i) => end - i * run;
  const top = (i) => base + (i + 1) * rise;

  for (let i = 0; i < count; i++) {
    const joints = [-half, -0.3 + next() * 0.6, half];
    for (let j = 0; j + 1 < joints.length; j++) {
      const from = joints[j] + (j === 0 ? 0 : GAP / 4);
      const to = joints[j + 1] - (j + 2 === joints.length ? 0 : GAP / 4);
      // Tucked 3 cm under the riser of the next, and sunk 1 cm into the one before.
      slab(mesh, next, [front(i) - run - 0.03, top(i) - rise - 0.01, from], [front(i), top(i), to], {
        material: 'worn',
        bevel: 0.015,
        chip: 0.02,
      });
    }
    // The mortar in the body of the stair, under this tread.
    const faces = ['+x', '+z', '-z'];
    mortar(mesh, [front(i) - run, FOOT, -half + 0.05], [front(i), top(i) - 0.08, half - 0.05], undefined, faces);
  }

  // Under the treads, the cheek in courses. Where a course is higher than a tread lies, its stones
  // are cut down to it.
  for (let from = 0; from < top(count - 1) - rise; from += CHEEK) {
    const under = Array.from({ length: count }, (_, i) => Math.min(from + CHEEK, top(i) - rise));
    for (let i = 0; i < count; ) {
      let last = i;
      while (last + 1 < count && under[last + 1] === under[i]) last++;
      if (under[i] > from + 1e-9) {
        const full = under[i] >= from + CHEEK - 1e-9;
        cheekStones(mesh, next, [front(last) - run, front(i)], [
          from + (from === 0 ? 0 : GAP / 2),
          under[i] - (full ? GAP / 2 : 0),
        ]);
      }
      i = last + 1;
    }
  }
  cheekStones(mesh, next, [-end, end], [FOOT, -0.004]);
};

/**
 * How high over its floor the coping of a floor edge stands, how deep the edge goes under it, how
 * far out past the rim its face stands and how far in the coping reaches, over the ends of the slabs.
 */
const EDGE = { top: 0.03, foot: -0.4, out: 0.03, in: 0.1, coping: -0.08 };

/** Where the stones of a run of 2 m along x are cut into three or four. */
const cutsOf = (next, count) =>
  Array.from({ length: count + 1 }, (_, i) =>
    i === 0 || i === count ? -1 + (2 * i) / count : -1 + (2 * (i + (next() - 0.5) * 0.3)) / count,
  );

/**
 * The edge of a floor that ends in the air, facing +z, from 0.4 m under the floor to 3 cm over it: a
 * coping of dressed stones on the rim and a course of stones under it, set a little back.
 */
function floorEdge(mesh) {
  const next = random(419);
  const run = (count, [from, to], [back, front], faces, options) => {
    const cuts = cutsOf(next, count);
    for (let i = 0; i < count; i++) {
      // The ends of the run show at a corner of a floor.
      const ends = [i === 0 && '-x', i + 1 === count && '+x'].filter(Boolean);
      const left = i === 0 ? cuts[i] : cuts[i] + GAP / 2;
      const right = i + 1 === count ? cuts[i + 1] : cuts[i + 1] - GAP / 2;
      block(mesh, [left, from, back], [right, to, front], next, {
        faces: [...faces, ...ends],
        ...options,
      });
    }
  };
  run(4, [EDGE.coping + GAP / 2, EDGE.top], [-EDGE.in, EDGE.out], ['+z', '+y'], {
    material: 'dressed',
    cells: [2, 1, 1],
    rough: 0,
    chip: 0.012,
    bevel: 0.012,
  });
  run(3, [EDGE.foot, EDGE.coping - GAP / 2], [-0.06, EDGE.out - 0.012], ['+z'], {
    cells: [2, 1, 1],
    chip: 0.02,
    rough: 0.008,
  });
  // Behind the joints.
  mortar(mesh, [-1 + RECESS, EDGE.foot + 0.01, -0.08], [1 - RECESS, -0.02, -0.005], undefined, ['+z']);
}

export const STOREY = [
  { id: 'storey-wall-a', build: wall(241) },
  {
    id: 'storey-wall-b',
    // Two stones of one face have broken away.
    build: wall(251, [
      [4, 0.2],
      [2, -0.35],
    ]),
  },
  { id: 'storey-wall-c', build: wall(257, [[3, -0.1]]) },
  { id: 'storey-loculus', build: loculus },
  {
    id: 'storey-corner',
    build: corner(263, 6, COPING.top + COPING.under, { rough: 0, chip: 0 }),
  },
  { id: 'storey-low-a', build: low(269, BROKEN[0]) },
  { id: 'storey-low-b', build: low(271, BROKEN[1]) },
  { id: 'storey-low-corner', build: corner(277, 2, 1) },
  { id: 'stair-flight-1', build: flight(1) },
  { id: 'stair-flight-2', build: flight(2) },
  { id: 'stair-flight-3', build: flight(3) },
  { id: 'stair-flight-4', build: flight(4) },
  { id: 'floor-edge', build: floorEdge },
];
