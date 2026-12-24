// The piers: a shaft of dressed stone on a base, a capital, and the stumps of the ribs that once held
// the vault. 1.2 m square and 4 m high, but for the ones that have broken.

import { Mesh, place, random } from './mesh.mjs';
import { block, mortar } from './masonry.mjs';
import { ALL_FACES, extrude } from './shapes.mjs';

/** The upper faces of a pier that broke, and all of one that fell: `pier` looks like fur in low light. */
const WEATHERED = 'worn';

/** A square slab of one or more stones, `half` wide either way, between two heights. */
function course(mesh, next, half, from, to, split, { faces = ['+x', '-x', '+y', '+z', '-z'], top } = {}) {
  const sides = [-half, ...(split ? [0.006 * (next() - 0.5)] : []), half];
  for (let i = 0; i + 1 < sides.length; i++) {
    for (let j = 0; j + 1 < sides.length; j++) {
      block(mesh, [sides[i], from, sides[j]], [sides[i + 1], to, sides[j + 1]], next, {
        material: 'pier',
        top,
        cells: [1, 1, 1],
        chip: 0.035,
        faces,
      });
    }
  }
}

/** Where the shaft of a whole pier starts and ends, and its number of courses. */
const SHAFT = { from: 0.42, to: 3.17, courses: 7 };
const DRUM = (SHAFT.to - SHAFT.from) / SHAFT.courses;

/**
 * The shaft: courses of dressed stone, 1 m square, each of two halves that lie across the two of
 * the course below, with its corners cut back. A broken one has fewer `courses`, and of its last
 * course only the first half is left.
 */
function drums(mesh, next, { courses = SHAFT.courses, broken = false } = {}) {
  const { from } = SHAFT;
  const height = DRUM;
  const top = broken ? WEATHERED : undefined;
  for (let i = 0; i < courses; i++) {
    const last = broken && i === courses - 1;
    const half = 0.495 - next() * 0.008;
    const cut = (next() - 0.5) * 0.2;
    for (const [low, high] of [
      [-half, cut - 0.006],
      [cut + 0.006, half],
    ].slice(0, last ? 1 : 2)) {
      const min = [-half, from + i * height + 0.007, low];
      const max = [half, from + (i + 1) * height - 0.007, high];
      if (i % 2) [min[0], min[2], max[0], max[2]] = [low, -half, high, half];
      block(mesh, min, max, next, {
        material: 'pier',
        top,
        bevel: 0.035,
        chip: 0.035,
        cells: i % 2 ? [1, 1, 2] : [2, 1, 1],
        // Each stone lies on the one below: nobody sees its underside.
        faces: ['+x', '-x', '+y', '+z', '-z'],
        ...(last ? { chip: 0.11, rough: 0.03, cells: [2, 2, 2], even: true } : {}),
      });
    }
  }
  const end = broken ? from + (courses - 1) * height - 0.03 : SHAFT.to;
  mortar(mesh, [-0.45, from, -0.45], [0.45, end, 0.45], top);
}

/**
 * A stump of a rib: an arc of stone that springs from the capital towards one corner. `reach` is
 * how far round the quarter circle it got before it broke.
 */
function rib(mesh, next, [dx, dz], reach) {
  if (!reach) return;
  const part = new Mesh();
  const at = (radius, angle) => [0.56 - radius * Math.cos(angle), 3.57 + radius * Math.sin(angle)];
  const arc = (radius, from, to) => [from, (from + to) / 2, to].map((angle) => at(radius, angle));
  const end = (reach * Math.PI) / 2;
  const count = Math.max(1, Math.round(reach * 3));
  for (let i = 0; i < count; i++) {
    const from = (end * i) / count + 0.02;
    const to = (end * (i + 1)) / count - 0.02;
    // The last stone is broken: its inner corner stops short of its outer one.
    const short = i === count - 1 ? from + (to - from) * (0.35 + next() * 0.3) : to;
    const outline = [...arc(0.43, from, to).reverse(), ...arc(0.27, from, short)];
    extrude(part, 'pier', outline, -0.105, 0.105, { u: 0.2 + next(), v: 0.55 });
  }
  place(mesh, part, { y: (Math.atan2(-dz, dx) * 180) / Math.PI }, [0, 0, 0]);
}

const CORNERS = [
  [1, 1],
  [-1, 1],
  [-1, -1],
  [1, -1],
];

function base(mesh, next, top) {
  // The one on the floor has its underside too: the model reaches the floor.
  course(mesh, next, 0.6, 0, 0.3, true, { faces: ALL_FACES, top });
  course(mesh, next, 0.555, 0.3, 0.43, false, { top });
}

function capital(mesh, next) {
  course(mesh, next, 0.535, 3.16, 3.27, false);
  course(mesh, next, 0.57, 3.26, 3.43, true);
  course(mesh, next, 0.6, 3.43, 3.6, true);
}

const pier = (seed, ribs) => (mesh) => {
  const next = random(seed);
  base(mesh, next);
  drums(mesh, next);
  capital(mesh, next);
  block(mesh, [-0.24, 3.59, -0.24], [0.24, 3.76, 0.24], next, { material: 'pier', chip: 0.07, cells: [1, 1, 1] });
  CORNERS.forEach((corner, i) => rib(mesh, next, corner, ribs[i]));
};

/** The way of each arch that a pier carried: +x, +z, -x and -z, as turns about the y axis. */
const ARCH_TURNS = [0, -90, 180, 90];

/**
 * What is left of an arch that sprang from the capital towards +x, before its turn: wedges of
 * stone along a circle of 1.9 m, up to `reach` degrees round it.
 */
function springer(mesh, next, turn, reach) {
  const part = new Mesh();
  const at = (radius, angle) => [2.3 - radius * Math.cos(angle), 3.55 + radius * Math.sin(angle)];
  const count = Math.round(reach / 9);
  for (let i = 0; i < count; i++) {
    const [from, to] = [i, i + 1].map((k) => (((reach * k) / count) * Math.PI) / 180);
    const last = i === count - 1;
    const gap = 0.004;
    // The last stone broke aslant.
    const short = last ? from + (to - from) * 0.45 : to - gap;
    const proud = next() * 0.025;
    const outline = [
      at(2.05 - proud, from + gap),
      at(1.7 + proud, from + gap),
      at(1.7 + proud, short),
      at(2.05 - proud, to - gap),
    ];
    extrude(part, 'pier', outline, -0.19 + next() * 0.02, 0.19 - next() * 0.02, {
      u: 0.32 + next() * 0.3,
      v: 0.75,
    });
  }
  place(mesh, part, { y: turn }, [0, 0, 0]);
}

/** A pier that still holds the feet of the arches, each `reaches` degrees long. */
const springing = (seed, reaches) => (mesh) => {
  const next = random(seed);
  base(mesh, next);
  drums(mesh, next);
  capital(mesh, next);
  reaches.forEach((reach, i) => {
    if (reach) springer(mesh, next, ARCH_TURNS[i], reach);
  });
};

/** A pier that snapped: its base and the lowest `courses` of its shaft. */
const snapped = (seed, courses) => (mesh) => {
  const next = random(seed);
  base(mesh, next, WEATHERED);
  drums(mesh, next, { courses, broken: true });
};

/** The shaft of a pier that lies on the floor along x, as it fell, in two lengths. */
function fallen(mesh) {
  const next = random(197);
  const lengths = [
    { x: [-0.86, -0.02], half: 0.43, turn: { x: 4, y: 4 }, z: 0.03 },
    { x: [0.03, 0.84], half: 0.42, turn: { x: -3, y: -5, z: 2 }, z: -0.02 },
  ];
  for (const { x, half, turn, z } of lengths) {
    block(mesh, [x[0], 0, z - half], [x[1], 2 * half, z + half], next, {
      material: WEATHERED,
      bevel: 0.04,
      chip: 0.09,
      rough: 0.025,
      cells: [2, 2, 2],
      even: true,
      turn,
    });
  }
}

export const PIERS = [
  { id: 'pier-a', build: pier(61, [1, 0.45, 0.7, 0.95]) },
  { id: 'pier-b', build: pier(73, [0.5, 1, 0.85, 0]) },
  { id: 'pier-arch-a', build: springing(181, [54, 27, 36, 0]) },
  { id: 'pier-arch-b', build: springing(191, [0, 45, 18, 36]) },
  { id: 'pier-broken', build: snapped(83, 5) },
  { id: 'pier-stump', build: snapped(89, 2) },
  { id: 'pier-fallen', build: fallen },
];
