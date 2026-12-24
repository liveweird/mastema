// The bones of the dead: skulls, long bones and whole skeletons.

import { ellipsoid, tube } from './shapes.mjs';

/** A skull, looking along +y: the dead lie on their backs. */
export function skull(mesh, [x, y, z]) {
  ellipsoid(mesh, 'bone', [x, y, z], [0.085, 0.078, 0.1], 10, 8);
  ellipsoid(mesh, 'bone', [x, y - 0.02, z + 0.09], [0.052, 0.042, 0.048], 8, 6);
  for (const side of [-1, 1]) {
    ellipsoid(mesh, 'coal', [x + side * 0.033, y + 0.064, z + 0.04], [0.025, 0.018, 0.024], 7, 5);
  }
  ellipsoid(mesh, 'coal', [x, y + 0.052, z + 0.085], [0.011, 0.01, 0.016], 6, 4);
}

/** A long bone from one point to another, knobbed at both ends. */
export function limb(mesh, from, to, thick = 0.018) {
  const middle = [0, 1, 2].map((i) => (from[i] + to[i]) / 2);
  tube(mesh, 'bone', [from, middle, to], [thick * 1.4, thick * 0.85, thick * 1.4], 5);
  for (const end of [from, to]) {
    ellipsoid(mesh, 'bone', end, [thick * 1.6, thick * 1.4, thick * 1.6], 5, 3);
  }
}

/** A skeleton on its back with its head towards -z, lying on a surface at height `y`. */
export function skeleton(mesh, next, y, chestOnly = false) {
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
