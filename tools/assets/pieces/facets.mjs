// Broken surfaces: flat triangles with hard edges, textured flat on the side that each faces most.
// Dressed stone is rounded and smooth (shapes.mjs); hewn rock and split wood are not.

import { add, cross, dot, normalise, scale, sub } from './mesh.mjs';

/** A value in 0..1 from three numbers, the same for the same place, and a seed. */
export function hashAt([x, y, z], seed) {
  let h = seed >>> 0;
  for (const value of [x, y, z]) {
    h = Math.imul(h ^ Math.round(value * 1024), 0x27d4eb2d) >>> 0;
    h = (h ^ (h >>> 15)) >>> 0;
  }
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** The place on a flat texture of a point of a face that looks along `normal`, in metres. */
export function flatUv([x, y, z], [nx, ny, nz], [u, v]) {
  const [ax, ay, az] = [Math.abs(nx), Math.abs(ny), Math.abs(nz)];
  if (ay >= ax && ay >= az) return [u + x, v + z];
  if (ax >= az) return [u - z * Math.sign(nx), v - y];
  return [u + x * Math.sign(nz), v - y];
}

/**
 * One flat triangle that looks to the side of `out`, whatever the order of its corners. `uv(point,
 * normal)` gives its texture place.
 */
export function facet(mesh, material, corners, out, uv) {
  let [a, b, c] = corners;
  let normal = cross(sub(b, a), sub(c, a));
  if (dot(normal, normal) < 1e-12) return;
  if (dot(normal, out) < 0) {
    [b, c] = [c, b];
    normal = scale(normal, -1);
  }
  normal = normalise(normal);
  const points = [a, b, c];
  mesh.add(
    material,
    points,
    [normal, normal, normal],
    points.map((point) => uv(point, normal)),
    [0, 1, 2],
  );
}

/** A four-cornered face, in order round it, cut along its shorter diagonal. */
export function quad(mesh, material, [a, b, c, d], out, uv) {
  const across = (p, q) => dot(sub(p, q), sub(p, q));
  if (across(a, c) <= across(b, d)) {
    facet(mesh, material, [a, b, c], out, uv);
    facet(mesh, material, [a, c, d], out, uv);
  } else {
    facet(mesh, material, [a, b, d], out, uv);
    facet(mesh, material, [b, c, d], out, uv);
  }
}

const GOLD = (1 + Math.sqrt(5)) / 2;
const CORNERS = [
  [-1, GOLD, 0], [1, GOLD, 0], [-1, -GOLD, 0], [1, -GOLD, 0],
  [0, -1, GOLD], [0, 1, GOLD], [0, -1, -GOLD], [0, 1, -GOLD],
  [GOLD, 0, -1], [GOLD, 0, 1], [-GOLD, 0, -1], [-GOLD, 0, 1],
].map(normalise);
const FACES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
  [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
  [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];

/** Eight faces for a stone too small for more to show. */
const SIX = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
];
const EIGHT = [
  [0, 2, 4], [4, 2, 1], [1, 2, 5], [5, 2, 0],
  [4, 3, 0], [1, 3, 4], [5, 3, 1], [0, 3, 5],
];

/**
 * A loose broken lump: twenty faces round `centre`, or eight for a small one, each corner at its own
 * distance, never beyond `radii`. `yaw` turns it about the upright axis, in radians.
 */
export function lump(mesh, material, centre, radii, next, { yaw = next() * 7, rough = 0.4 } = {}) {
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const offset = [next() * 3, next() * 3];
  const small = Math.max(...radii) < 0.07;
  const points = (small ? SIX : CORNERS).map(([x, y, z]) => {
    const out = 1 - rough * next();
    const [px, pz] = [x * radii[0] * out, z * radii[2] * out];
    return add(centre, [px * cos - pz * sin, y * radii[1] * out, px * sin + pz * cos]);
  });
  for (const face of small ? EIGHT : FACES) {
    const corners = face.map((i) => points[i]);
    const middle = scale(corners.reduce(add), 1 / 3);
    facet(mesh, material, corners, sub(middle, centre), (point, normal) =>
      flatUv(point, normal, offset),
    );
  }
}
