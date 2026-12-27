// The leaf of a door: upright planks bound with iron, and a ring to pull it by. Two of them close a
// doorway, the second turned by half a turn, so that they meet at the +x end of each. Both faces
// are finished, for a door is seen from both rooms. And the grate that stands across a stair well.

import { random } from './mesh.mjs';
import { ellipsoid, stone, tube } from './shapes.mjs';

const HALF = 1.05 / 2;
/** The floor is at y = 0. The foot reaches this far under it, as the box of a doorway does. */
const FOOT = -0.3;
const GAP = 0.022;
/** Half the thickness of a band: it stands proud of every plank. */
const BAND = 0.069;

/** From -x to +x: width, top, how far each face stands out, and a slight twist in degrees. */
const PLANKS = [
  { width: 0.2, top: 3, front: 0.052, back: 0.044, twist: 2.5 },
  { width: 0.18, top: 2.958, front: 0.042, back: 0.053, twist: -3 },
  { width: 0.206, top: 2.99, front: 0.055, back: 0.047, twist: 1 },
  { width: 0.174, top: 2.945, front: 0.044, back: 0.055, twist: -2 },
  { width: 0.202, top: 2.98, front: 0.05, back: 0.046, twist: 3 },
];

/** The heights of the bands over the floor. */
const BANDS = [0.42, 1.72, 2.62];

/**
 * One upright plank. Its worn head is a part of its own: in one solid with the rest, the slant of
 * the end would shade the plank over the whole of its last cell, 0.66 m of it. The foot is under
 * the floor, and is left plain for the same reason.
 */
function plank(mesh, next, min, max, twist) {
  const joint = max[1] - 0.12;
  const sides = ['+x', '-x', '+z', '-z'];
  const worn = {
    bevel: 0.016,
    rough: 0.006,
    chip: 0.035,
    seed: Math.floor(next() * 1e6),
    turn: { y: twist },
  };
  stone(mesh, 'wood', {
    ...worn,
    min,
    max: [max[0], joint, max[2]],
    cells: [1, 5, 1],
    open: ['-y', '+y'],
    faces: sides,
  });
  stone(mesh, 'wood', {
    ...worn,
    min: [min[0], joint, min[2]],
    max,
    cells: [1, 1, 1],
    open: ['-y'],
    faces: [...sides, '+y'],
  });
}

function planks(mesh, next) {
  let left = -HALF;
  for (const { width, top, front, back, twist } of PLANKS) {
    plank(mesh, next, [left, FOOT, -back], [left + width, top, front], twist);
    left += width + GAP;
  }
  // Behind the gaps, so that nothing shows through a shut door. Iron is darker than wood.
  stone(mesh, 'iron', {
    min: [-HALF + 0.01, FOOT, -0.018],
    max: [HALF - 0.01, 2.93, 0.018],
    faces: ['+z', '-z'],
    cells: [1, 1, 1],
    bevel: 0.002,
  });
}

/** A strap across both faces, with a rivet through each plank. */
function band(mesh, y) {
  stone(mesh, 'iron', {
    min: [-HALF, y - 0.065, -BAND],
    max: [HALF, y + 0.065, BAND],
    bevel: 0.012,
    cells: [1, 1, 1],
  });
  let left = -HALF;
  for (const { width } of PLANKS) {
    for (const side of [-BAND, BAND]) {
      ellipsoid(mesh, 'iron', [left + width / 2, y, side], [0.028, 0.028, 0.017], 6, 4);
    }
    left += width + GAP;
  }
}

/** A ring that hangs from a boss on a round plate, on both faces at the same place along x. */
function rings(mesh, x, y) {
  const radius = 0.115;
  const steps = 16;
  for (const side of [-1, 1]) {
    ellipsoid(mesh, 'iron', [x, y + radius, side * 0.052], [0.08, 0.08, 0.016], 10, 4);
    ellipsoid(mesh, 'iron', [x, y + radius, side * 0.06], [0.042, 0.042, 0.032], 8, 5);
    const path = Array.from({ length: steps + 1 }, (_, i) => {
      const angle = (i / steps) * 2 * Math.PI;
      return [x + radius * Math.sin(angle), y + radius * Math.cos(angle), side * 0.077];
    });
    tube(mesh, 'iron', path, 0.021, 6);
  }
}

function leaf(mesh) {
  planks(mesh, random(173));
  for (const y of BANDS) band(mesh, y);
  // Near the edge at which the two leaves meet, at the height of a hand.
  rings(mesh, 0.33, 1.15);
}

/** Where the bars of the well grate stand, and the heights of its rails. */
const BARS = [-0.6, -0.36, -0.12, 0.12, 0.36, 0.6];
const RAILS = [0.28, 1.15, 1.95];

/**
 * The grate across the head of a stair: spiked bars on three rails, whose ends go into the walls
 * beside them, and on its front, towards +z, a lock plate with a ring at the height of a hand. Its
 * boxes are its bars, rails and plate, so that light passes between them.
 */
function wellGrate(mesh) {
  for (const x of BARS) {
    const path = [[x, -0.05, 0], [x, 1, 0], [x, 2.04, 0], [x, 2.2, 0]];
    tube(mesh, 'iron', path, [0.03, 0.03, 0.03, 0.006], 8);
  }
  for (const y of RAILS) {
    stone(mesh, 'iron', { min: [-0.77, y - 0.035, -0.055], max: [0.77, y + 0.035, 0.055], bevel: 0.008 });
    for (const x of BARS) {
      ellipsoid(mesh, 'iron', [x, y, 0.055], [0.018, 0.018, 0.012], 6, 4);
    }
  }
  stone(mesh, 'iron', { min: [-0.15, 1.02, -0.07], max: [0.15, 1.28, 0.07], bevel: 0.012, cells: [1, 1, 1] });
  const steps = 16;
  const path = Array.from({ length: steps + 1 }, (_, i) => {
    const angle = (i / steps) * 2 * Math.PI;
    return [0.075 * Math.sin(angle), 1.075 + 0.075 * Math.cos(angle), 0.09];
  });
  tube(mesh, 'iron', path, 0.016, 6);
  ellipsoid(mesh, 'iron', [0, 1.15, 0.075], [0.035, 0.035, 0.025], 8, 5);
}

export const DOORS = [
  { id: 'door-leaf', build: leaf },
  { id: 'well-grate', build: wellGrate },
];
