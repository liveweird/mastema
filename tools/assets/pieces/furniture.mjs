// What stands on the floor of a catacomb: sarcophagi, the brazier and the bier.

import { Mesh, place, random } from './mesh.mjs';
import { block } from './masonry.mjs';
import { ALL_FACES, ellipsoid, lathe, stone, tube } from './shapes.mjs';

/**
 * A stone whose longer side may run along z. It is built along x and turned, so that it lies along
 * the courses of its texture.
 */
function slab(mesh, next, min, max, options = {}) {
  const size = [0, 1, 2].map((axis) => max[axis] - min[axis]);
  // Nobody sees the underside.
  options = { faces: ['+x', '-x', '+y', '+z', '-z'], ...options };
  const coarse = (length) => Math.max(1, Math.round(length / 0.6));
  const long = Math.max(size[0], size[2]);
  const short = Math.min(size[0], size[2]);
  options = { cells: [coarse(long), coarse(size[1]), coarse(short)], ...options };
  if (size[0] >= size[2]) {
    block(mesh, min, max, next, options);
    return;
  }
  const middle = [0, 1, 2].map((axis) => (min[axis] + max[axis]) / 2);
  const half = [size[2] / 2, size[1] / 2, size[0] / 2];
  block(mesh, middle.map((v, i) => v - half[i]), middle.map((v, i) => v + half[i]), next, {
    ...options,
    turn: { y: 90 },
  });
}

/** Stones of one long body, cut across z at `joints`. */
function row(mesh, next, x, y, joints, options) {
  for (let i = 0; i + 1 < joints.length; i++) {
    slab(mesh, next, [x[0], y[0], joints[i] + 0.003], [x[1], y[1], joints[i + 1] - 0.003], options);
  }
}

/** The coffin: a plinth, carved sides with pilasters and a cross at each end. It has no lid. */
function coffin(mesh, next) {
  for (const x of [[-0.5, 0], [0, 0.5]]) {
    // On the floor, so with its underside: the model reaches it.
    row(mesh, next, x, [0, 0.13], [-1.1, 0.04 + x[0] * 0.5, 1.1], { chip: 0.03, faces: ALL_FACES });
  }
  for (const side of [-1, 1]) {
    const wall = (from, to) => [Math.min(side * from, side * to), Math.max(side * from, side * to)];
    // The panel, then its frame.
    row(mesh, next, wall(0.3, 0.405), [0.12, 0.74], [-1.02, 0.1 * side, 1.02], { chip: 0.015 });
    row(mesh, next, wall(0.38, 0.45), [0.12, 0.22], [-1.04, 0, 1.04], { chip: 0.015 });
    row(mesh, next, wall(0.38, 0.45), [0.64, 0.74], [-1.04, -0.2, 1.04], { chip: 0.015 });
    for (const z of [-0.98, -0.34, 0.34, 0.98]) {
      slab(mesh, next, [wall(0.39, 0.47)[0], 0.2, z - 0.065], [wall(0.39, 0.47)[1], 0.66, z + 0.065]);
    }
    const end = (from, to) => [Math.min(side * from, side * to), Math.max(side * from, side * to)];
    const [near, far] = end(0.95, 1.05);
    slab(mesh, next, [-0.405, 0.12, near], [0.405, 0.74, far]);
    const [out0, out1] = end(1.03, 1.08);
    slab(mesh, next, [-0.055, 0.2, out0], [0.055, 0.67, out1], { bevel: 0.015, chip: 0.01 });
    slab(mesh, next, [-0.19, 0.46, out0], [0.19, 0.56, out1], { bevel: 0.015, chip: 0.01 });
  }
  stone(mesh, 'blocks', { min: [-0.3, 0.12, -0.96], max: [0.3, 0.2, 0.96], bevel: 0.002, cells: [1, 1, 1], uv: () => ({ u: 0.03, v: 0.43, su: 0.4, sv: 0.2 }) });
}

/** The lid, lying flat with its underside at y = 0, `wide` by `long`, with a raised cross. */
function lid(next, wide, long) {
  const mesh = new Mesh();
  const [x, z] = [wide / 2, long / 2];
  for (const side of [[-x, 0], [0, x]]) {
    row(mesh, next, side, [0, 0.1], [-z, -z / 3 + 0.05, z / 3 + 0.02, z], { chip: 0.03 });
  }
  slab(mesh, next, [-0.07, 0.09, -z * 0.72], [0.07, 0.135, z * 0.76], { bevel: 0.018 });
  slab(mesh, next, [-0.25, 0.092, -z * 0.5], [0.25, 0.14, -z * 0.36], { bevel: 0.018 });
  return mesh;
}

/** A skull, looking along +y: the dead lie on their backs. */
function skull(mesh, [x, y, z]) {
  ellipsoid(mesh, 'bone', [x, y, z], [0.085, 0.078, 0.1], 10, 8);
  ellipsoid(mesh, 'bone', [x, y - 0.02, z + 0.09], [0.052, 0.042, 0.048], 8, 6);
  for (const side of [-1, 1]) {
    ellipsoid(mesh, 'coal', [x + side * 0.033, y + 0.064, z + 0.04], [0.025, 0.018, 0.024], 7, 5);
  }
  ellipsoid(mesh, 'coal', [x, y + 0.052, z + 0.085], [0.011, 0.01, 0.016], 6, 4);
}

/** A long bone from one point to another, knobbed at both ends. */
function limb(mesh, from, to, thick = 0.018) {
  const middle = [0, 1, 2].map((i) => (from[i] + to[i]) / 2);
  tube(mesh, 'bone', [from, middle, to], [thick * 1.4, thick * 0.85, thick * 1.4], 5);
  for (const end of [from, to]) {
    ellipsoid(mesh, 'bone', end, [thick * 1.6, thick * 1.4, thick * 1.6], 5, 3);
  }
}

/** A skeleton on its back with its head towards -z, lying on a surface at height `y`. */
function skeleton(mesh, next, y, chestOnly = false) {
  const jitter = () => (next() - 0.5) * 0.03;
  skull(mesh, [0.02, y + 0.08, -0.76]);
  for (let i = 0; i < (chestOnly ? 9 : 13); i++) {
    ellipsoid(mesh, 'bone', [jitter() * 0.4, y + 0.03, -0.62 + i * 0.055], [0.03, 0.026, 0.022], 6, 3);
  }
  for (let i = 0; i < 6; i++) {
    const z = -0.52 + i * 0.062;
    const wide = 0.17 - Math.abs(i - 2) * 0.014;
    for (const side of [-1, 1]) {
      const path = [
        [side * 0.015, y + 0.04, z],
        [side * wide * 0.65, y + 0.1 + jitter() * 0.5, z + 0.012],
        [side * wide, y + 0.075, z + 0.028],
        [side * wide * 0.72, y + 0.115 - i * 0.008, z + 0.055],
      ];
      tube(mesh, 'bone', path, [0.011, 0.01, 0.009, 0.006], 4);
    }
  }
  // In a coffin only what the gap shows is worth building.
  if (chestOnly) return;
  for (const side of [-1, 1]) {
    ellipsoid(mesh, 'bone', [side * 0.07, y + 0.045, 0.09], [0.075, 0.035, 0.085], 8, 5);
    limb(mesh, [side * 0.1, y + 0.04, 0.13], [side * (0.13 + jitter()), y + 0.03, 0.52], 0.022);
    limb(mesh, [side * 0.135, y + 0.03, 0.56], [side * (0.12 + jitter()), y + 0.025, 0.93], 0.017);
    ellipsoid(mesh, 'bone', [side * 0.13, y + 0.03, 0.98], [0.035, 0.025, 0.06], 7, 4);
    limb(mesh, [side * 0.2, y + 0.04, -0.54], [side * 0.27, y + 0.028, -0.24], 0.017);
    limb(mesh, [side * 0.275, y + 0.028, -0.2], [side * 0.14, y + 0.05 + jitter(), 0.03], 0.012);
    limb(mesh, [side * 0.02, y + 0.07, -0.58], [side * 0.18, y + 0.055, -0.55], 0.009);
  }
}

const sarcophagus = (seed, askew) => (mesh) => {
  const next = random(seed);
  coffin(mesh, next);
  if (askew) {
    skeleton(mesh, next, 0.2, true);
    place(mesh, lid(next, 0.86, 2.0), { y: 4.5 }, [0, 0.74, 0.1]);
  } else {
    place(mesh, lid(next, 0.98, 2.18), {}, [0, 0.74, 0]);
  }
  return [{ min: [-0.5, -0.05, -1.1], max: [0.5, 0.9, 1.1] }];
};

/** An iron bowl of coals on three legs, on a stone. The flame is the game's to draw. */
function brazier(mesh) {
  const next = random(131);
  block(mesh, [-0.25, 0, -0.25], [0.25, 0.14, 0.25], next, { cells: [2, 1, 2] });
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * 2 * Math.PI + 0.4;
    const at = (radius, y) => [radius * Math.cos(angle), y, radius * Math.sin(angle)];
    const path = [at(0.23, 0.13), at(0.21, 0.19), at(0.13, 0.36), at(0.1, 0.55), at(0.16, 0.72), at(0.3, 0.85)];
    tube(mesh, 'iron', path, [0.028, 0.024, 0.022, 0.022, 0.022, 0.02], 7);
    ellipsoid(mesh, 'iron', at(0.235, 0.145), [0.045, 0.02, 0.045], 7, 4);
  }
  lathe(mesh, 'iron', [[0.105, 0.52], [0.125, 0.54], [0.125, 0.57], [0.105, 0.59]], 16);
  const bowl = [
    [0, 0.76],
    [0.16, 0.775],
    [0.28, 0.84],
    [0.36, 0.95],
    [0.385, 1.04],
    [0.4, 1.05],
    [0.4, 1.09],
    [0.36, 1.09],
    [0.345, 1.02],
    [0.3, 0.945],
    [0.2, 0.875],
    [0, 0.85],
  ];
  lathe(mesh, 'iron', bowl, 18);
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * 2 * Math.PI;
    ellipsoid(mesh, 'iron', [0.388 * Math.cos(angle), 1.015, 0.388 * Math.sin(angle)], [0.014, 0.014, 0.014], 6, 4);
  }
  for (let i = 0; i < 34; i++) {
    const out = Math.sqrt(next()) * 0.27;
    const angle = next() * 2 * Math.PI;
    const size = 0.05 + next() * 0.055;
    const y = 0.9 + out * 0.2 + next() * 0.05 * (1 - out * 2);
    const at = [out * Math.cos(angle), y, out * Math.sin(angle)];
    const radii = [size * (0.45 + next() * 0.35), size * (0.3 + next() * 0.25), size * 0.5];
    ellipsoid(mesh, 'coal', at, radii, 5, 3);
  }
  return [
    { min: [-0.25, -0.05, -0.25], max: [0.25, 0.2, 0.25] },
    { min: [-0.23, 0.15, -0.23], max: [0.23, 0.78, 0.23] },
    { min: [-0.4, 0.73, -0.4], max: [0.4, 1.1, 0.4] },
  ];
}

/** A plank or post. */
function timber(mesh, next, min, max) {
  const u = next() * 2;
  stone(mesh, 'wood', {
    min,
    max,
    bevel: 0.012,
    rough: 0.006,
    chip: 0.02,
    seed: Math.floor(next() * 1e6),
    cells: [0, 1, 2].map((axis) => Math.max(1, Math.round((max[axis] - min[axis]) / 0.7))),
    uv: () => ({ u, v: u, su: 1, sv: 1 }),
  });
}

/** A wooden bier with iron bands, and whoever was left on it. */
function bier(mesh) {
  const next = random(149);
  const legs = [];
  for (const x of [-0.42, 0.42]) {
    for (const z of [-0.98, 0.98]) {
      // A little into the floor: its chipped foot stays within 5 cm of its box.
      timber(mesh, next, [x - 0.055, -0.01, z - 0.055], [x + 0.055, 0.72, z + 0.055]);
      stone(mesh, 'iron', { min: [x - 0.063, 0.57, z - 0.063], max: [x + 0.063, 0.63, z + 0.063], bevel: 0.006 });
      legs.push({ min: [x - 0.08, -0.05, z - 0.08], max: [x + 0.08, 0.6, z + 0.08] });
    }
    timber(mesh, next, [x - 0.045, 0.56, -1.09], [x + 0.045, 0.66, 1.09]);
    timber(mesh, next, [x - 0.03, 0.22, -0.95], [x + 0.03, 0.28, 0.95]);
    legs.push({ min: [x - 0.035, 0.2, -0.96], max: [x + 0.035, 0.3, 0.96] });
  }
  for (const z of [-0.98, 0.98]) timber(mesh, next, [-0.47, 0.56, z - 0.04], [0.47, 0.65, z + 0.04]);
  for (let i = 0; i < 5; i++) {
    const x = -0.45 + i * 0.182;
    const drop = next() * 0.012;
    timber(mesh, next, [x, 0.655 - drop, -1.05 + next() * 0.07], [x + 0.166, 0.705 - drop, 1.05 - next() * 0.07]);
  }
  skeleton(mesh, next, 0.7);
  return [{ min: [-0.5, 0.55, -1.1], max: [0.5, 0.88, 1.1] }, ...legs];
}

export const FURNITURE = [
  { id: 'sarcophagus-a', fades: false, build: sarcophagus(111, false) },
  { id: 'sarcophagus-b', fades: false, build: sarcophagus(113, true) },
  { id: 'brazier', fades: false, build: brazier },
  { id: 'bier', fades: false, build: bier },
];
