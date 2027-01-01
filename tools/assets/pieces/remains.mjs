// What is left of a barrel or a crate that has burnt out: a low heap of charred staves and boards on
// a bed of grey ash, with the hoop of the barrel bent among them. Nothing of it is solid: the
// simulation takes the boxes of the thing away and the game draws this in its place.

import { add, cross, Mesh, normalise, place, random, sub } from './mesh.mjs';
import { ellipsoid, extrude, tube } from './shapes.mjs';

/** How far the ash reaches from the middle, at its least and at its most, in metres. */
const ASH = { least: 0.25, most: 0.39, height: 0.045 };
/** How many sides its edge has. */
const SIDES = 22;

/** A low mound of ash with a ragged edge, not a disc. */
function ashBed(mesh, next) {
  const rings = [[[0, ASH.height, 0]], [], []];
  for (let i = 0; i < SIDES; i++) {
    const angle = -(i / SIDES) * 2 * Math.PI;
    const out = ASH.least + (ASH.most - ASH.least) * next();
    const at = (share, y) => [share * out * Math.cos(angle), y, share * out * Math.sin(angle)];
    rings[1].push(at(0.62, ASH.height * (0.4 + 0.6 * next())));
    rings[2].push(at(1, 0.004));
  }
  const positions = rings.flat();
  const indices = [];
  for (let i = 0; i < SIDES; i++) {
    const j = (i + 1) % SIDES;
    const [a, b, c, d] = [1 + i, 1 + j, 1 + SIDES + i, 1 + SIDES + j];
    indices.push(0, a, b, a, c, d, a, d, b);
  }
  const sums = positions.map(() => [0, 0, 0]);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3);
    const face = cross(sub(positions[b], positions[a]), sub(positions[c], positions[a]));
    for (const corner of [a, b, c]) sums[corner] = add(sums[corner], face);
  }
  const uvs = positions.map(([x, , z]) => [x, z]);
  mesh.add('cold-ash', positions, sums.map(normalise), uvs, indices);
}

/**
 * A stave or a board that the fire has left: so long and wide, its ends burnt into points. It lies
 * flat at `at`, its length turned by `yaw` and one end lifted by `lift`, both in degrees.
 */
function stave(mesh, material, { at, long, wide, yaw, lift = 0, next }) {
  const [l, w] = [long / 2, wide / 2];
  const outline = [
    [-l, -w],
    [l - 0.05 * next(), -w],
    [l - 0.01, -w * 0.4],
    [l - 0.03 - 0.06 * next(), w * 0.1],
    [l - 0.04 * next(), w],
    [-l + 0.01 + 0.04 * next(), w],
    [-l + 0.05 + 0.04 * next(), w * 0.1],
  ];
  const part = new Mesh();
  extrude(part, material, outline, -0.016, 0.016);
  place(mesh, part, { x: -90, z: lift, y: yaw }, at);
}

/**
 * The boards, as [x, y, z, long, wide, yaw, lift]. Most lie across one another, their ends past the
 * ash, a few stand up on them, and two were not burnt through and still show wood.
 */
const STAVES = [
  [-0.08, 0.035, -0.11, 0.56, 0.085, 12, 2],
  [0.06, 0.055, 0.1, 0.52, 0.075, -33, -4],
  [0.13, 0.045, -0.05, 0.5, 0.08, 78, 3],
  [-0.15, 0.06, 0.07, 0.44, 0.07, 116, 7],
  [0.18, 0.07, 0.14, 0.27, 0.08, 158, 19],
  [-0.17, 0.07, -0.13, 0.26, 0.07, -55, 24],
  [0.25, 0.015, -0.22, 0.2, 0.065, 38, 0],
  [-0.26, 0.015, 0.21, 0.22, 0.06, -14, 0],
  [0.04, 0.082, -0.08, 0.22, 0.06, -104, -22],
];
const HALF_BURNT = [
  [0.06, 0.062, -0.17, 0.26, 0.07, -8, 11],
  [-0.08, 0.06, 0.17, 0.28, 0.08, 31, 10],
];

/** The hoop of the barrel, broken open, out of round, one side still up on the heap. */
function hoop(mesh) {
  const points = 16;
  const path = Array.from({ length: points }, (_, i) => {
    const angle = 0.5 + (i / (points - 1)) * 5.4;
    const out = 0.29 + 0.035 * Math.sin(3 * angle) - (i > points - 4 ? 0.03 : 0);
    const y = 0.02 + 0.085 * Math.max(0, Math.sin(angle - 1.2)) ** 2;
    return [0.02 + out * Math.cos(angle), y, -0.01 + out * 0.9 * Math.sin(angle)];
  });
  tube(mesh, 'iron', path, 0.013, 5);
}

/** Lumps of charcoal on the ash and around it. */
function lumps(mesh, next) {
  for (let i = 0; i < 13; i++) {
    const angle = ((i + next()) / 13) * 2 * Math.PI;
    const out = 0.12 + 0.25 * next();
    const size = 0.016 + 0.022 * next() * next();
    const at = [out * Math.cos(angle), 0.052 - 0.1 * out, out * Math.sin(angle)];
    ellipsoid(mesh, 'coal', at, [size * (0.8 + next()), size * 0.6, size], 5, 3);
  }
}

function heap(mesh) {
  const next = random(307);
  ashBed(mesh, next);
  for (const [material, list] of [
    ['coal', STAVES],
    ['wood', HALF_BURNT],
  ]) {
    for (const [x, y, z, long, wide, yaw, lift] of list) {
      stave(mesh, material, { at: [x, y, z], long, wide, yaw, lift, next });
    }
  }
  hoop(mesh);
  lumps(mesh, next);
}

export const REMAINS = [{ id: 'charred-heap', build: heap }];
