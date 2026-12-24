// The piers: a shaft of dressed stone on a base, a capital, and the stumps of the ribs that once held
// the vault. 1.2 m square and 4 m high.

import { Mesh, place, random } from './mesh.mjs';
import { block, mortar } from './masonry.mjs';
import { ALL_FACES, extrude } from './shapes.mjs';

/** A square slab of one or more stones, `half` wide either way, between two heights. */
function course(mesh, next, half, from, to, split, faces = ['+x', '-x', '+y', '+z', '-z']) {
  const sides = [-half, ...(split ? [0.006 * (next() - 0.5)] : []), half];
  for (let i = 0; i + 1 < sides.length; i++) {
    for (let j = 0; j + 1 < sides.length; j++) {
      block(mesh, [sides[i], from, sides[j]], [sides[i + 1], to, sides[j + 1]], next, {
        cells: [1, 1, 1],
        chip: 0.035,
        faces,
      });
    }
  }
}

/**
 * The shaft: courses of dressed stone, 1 m square, each of two halves that lie across the two of
 * the course below, with its corners cut back.
 */
function drums(mesh, next, from, to) {
  const count = 7;
  const height = (to - from) / count;
  for (let i = 0; i < count; i++) {
    const half = 0.495 - next() * 0.008;
    const cut = (next() - 0.5) * 0.2;
    for (const [low, high] of [
      [-half, cut - 0.006],
      [cut + 0.006, half],
    ]) {
      const min = [-half, from + i * height + 0.007, low];
      const max = [half, from + (i + 1) * height - 0.007, high];
      if (i % 2) [min[0], min[2], max[0], max[2]] = [low, -half, high, half];
      block(mesh, min, max, next, {
        bevel: 0.035,
        chip: 0.035,
        cells: i % 2 ? [1, 1, 2] : [2, 1, 1],
        // Each stone lies on the one below: nobody sees its underside.
        faces: ['+x', '-x', '+y', '+z', '-z'],
      });
    }
  }
  mortar(mesh, [-0.45, from, -0.45], [0.45, to, 0.45]);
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
    extrude(part, 'blocks', outline, -0.105, 0.105, { u: 0.2 + next(), v: 0.55 });
  }
  place(mesh, part, { y: (Math.atan2(-dz, dx) * 180) / Math.PI }, [0, 0, 0]);
}

const CORNERS = [
  [1, 1],
  [-1, 1],
  [-1, -1],
  [1, -1],
];

const pier = (seed, ribs) => (mesh) => {
  const next = random(seed);
  // The one on the floor has its underside too: the model reaches the floor.
  course(mesh, next, 0.6, 0, 0.3, true, ALL_FACES);
  course(mesh, next, 0.555, 0.3, 0.43, false);
  drums(mesh, next, 0.42, 3.17);
  course(mesh, next, 0.535, 3.16, 3.27, false);
  course(mesh, next, 0.57, 3.26, 3.43, true);
  course(mesh, next, 0.6, 3.43, 3.6, true);
  block(mesh, [-0.24, 3.59, -0.24], [0.24, 3.76, 0.24], next, { chip: 0.07, cells: [1, 1, 1] });
  CORNERS.forEach((corner, i) => rib(mesh, next, corner, ribs[i]));
  return [
    { min: [-0.6, -0.05, -0.6], max: [0.6, 0.45, 0.6] },
    { min: [-0.5, 0.4, -0.5], max: [0.5, 3.3, 0.5] },
    { min: [-0.6, 3.25, -0.6], max: [0.6, 3.63, 0.6] },
    { min: [-0.45, 3.58, -0.45], max: [0.45, 4.0, 0.45] },
  ];
};

export const PIERS = [
  { id: 'pier-a', fades: true, build: pier(61, [1, 0.45, 0.7, 0.95]) },
  { id: 'pier-b', fades: true, build: pier(73, [0.5, 1, 0.85, 0]) },
];
