// The solids that pieces are made of. Each adds its triangles to a Mesh, with UVs in metres.

import { add, cross, dot, normalise, scale, sub, turn } from './mesh.mjs';

/** The faces of a box: where it looks, which way is right and which is up, seen from outside. */
const FACES = {
  '+x': { axis: 0, sign: 1, right: [0, 0, -1], up: [0, 1, 0] },
  '-x': { axis: 0, sign: -1, right: [0, 0, 1], up: [0, 1, 0] },
  '+y': { axis: 1, sign: 1, right: [1, 0, 0], up: [0, 0, -1] },
  '-y': { axis: 1, sign: -1, right: [1, 0, 0], up: [0, 0, 1] },
  '+z': { axis: 2, sign: 1, right: [1, 0, 0], up: [0, 1, 0] },
  '-z': { axis: 2, sign: -1, right: [-1, 0, 0], up: [0, 1, 0] },
};
export const ALL_FACES = Object.keys(FACES);
const AXES = 'xyz';

/** A value in 0..1 from three whole numbers and a seed. */
function hash(x, y, z, seed) {
  let h = seed >>> 0;
  for (const value of [x, y, z]) {
    h = Math.imul(h ^ (value | 0), 0x27d4eb2d) >>> 0;
    h = (h ^ (h >>> 15)) >>> 0;
  }
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** Smooth noise in 0..1. It repeats every 2 m along x, so that wall pieces meet without a step. */
export function noise([x, y, z], perMetre, seed) {
  const period = Math.round(2 * perMetre);
  const p = [x * perMetre, y * perMetre, z * perMetre];
  const base = p.map(Math.floor);
  const f = p.map((value, i) => {
    const t = value - base[i];
    return t * t * (3 - 2 * t);
  });
  let sum = 0;
  for (let corner = 0; corner < 8; corner++) {
    const at = [corner & 1, (corner >> 1) & 1, (corner >> 2) & 1];
    const weight = at.reduce((product, on, i) => product * (on ? f[i] : 1 - f[i]), 1);
    const ix = (((base[0] + at[0]) % period) + period) % period;
    sum += weight * hash(ix, base[1] + at[1], base[2] + at[2], seed);
  }
  return sum;
}

/** Where to cut one axis of a face: the two bevelled ends and `inner` parts between them. */
function cuts(low, high, bevel, inner, openLow, openHigh) {
  const from = openLow ? low : low + bevel;
  const to = openHigh ? high : high - bevel;
  const list = openLow ? [] : [low];
  for (let i = 0; i <= inner; i++) list.push(from + ((to - from) * i) / inner);
  if (!openHigh) list.push(high);
  return list;
}

/** Normals that follow the surface, shared by all vertices at one place and weighted by angle. */
function smoothNormals(positions, indices) {
  const key = (p) => p.map((value) => Math.round(value * 1e5)).join(',');
  const sums = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const corners = [0, 1, 2].map((j) => positions[indices[i + j]]);
    const flat = cross(sub(corners[1], corners[0]), sub(corners[2], corners[0]));
    if (dot(flat, flat) < 1e-18) continue;
    const face = normalise(flat);
    for (let j = 0; j < 3; j++) {
      const a = normalise(sub(corners[(j + 1) % 3], corners[j]));
      const b = normalise(sub(corners[(j + 2) % 3], corners[j]));
      const angle = Math.acos(Math.min(1, Math.max(-1, dot(a, b))));
      const k = key(corners[j]);
      sums.set(k, add(sums.get(k) ?? [0, 0, 0], scale(face, angle)));
    }
  }
  return positions.map((p) => normalise(sums.get(key(p)) ?? [0, 1, 0]));
}

/**
 * A box of stone, wood or iron with rounded edges, between `min` and `max`. It never reaches beyond
 * them: roughness and chips only take away.
 *
 * - `open` lists sides with a plain edge, where the neighbouring piece carries the stone on.
 * - `faces` lists the faces to build; leave out what nobody can see.
 * - `uv(face)` gives `{ u, v, su, sv }`: the texture place of the face's top left corner, and how
 *   many texture metres one metre of the face takes.
 * - `top` names another material for the upper face, where weather and feet have worn the stone.
 * - `turn` turns the finished solid about its middle, in degrees. It cannot be had with `top`.
 */
export function stone(mesh, material, options) {
  const { min, max, bevel = 0.02, rough = 0, chip = 0, seed = 1 } = options;
  const open = new Set(options.open ?? []);
  const size = sub(max, min);
  const middle = scale(add(min, max), 0.5);
  const radius = Math.min(bevel, ...size.map((length) => length * 0.45));
  const divide = options.cells ?? size.map((length) => Math.max(1, Math.round(length / 0.26)));
  const lowOpen = [0, 1, 2].map((axis) => open.has(`-${AXES[axis]}`));
  const highOpen = [0, 1, 2].map((axis) => open.has(`+${AXES[axis]}`));
  const grid = [0, 1, 2].map((axis) =>
    cuts(min[axis], max[axis], radius, divide[axis], lowOpen[axis], highOpen[axis]),
  );

  /** Where a point of the box's surface goes, once rounded and roughened. */
  const shape = (p) => {
    const inner = p.map((value, axis) =>
      Math.min(
        highOpen[axis] ? max[axis] : max[axis] - radius,
        Math.max(lowOpen[axis] ? min[axis] : min[axis] + radius, value),
      ),
    );
    const out = sub(p, inner);
    const length = Math.sqrt(dot(out, out));
    const normal = length > 1e-9 ? scale(out, 1 / length) : null;
    let at = normal ? add(inner, scale(normal, radius)) : p;
    if (rough || chip) {
      // Still at an open side, so that the two halves of a stone meet.
      let still = 1;
      for (let axis = 0; axis < 3; axis++) {
        if (lowOpen[axis]) still = Math.min(still, (p[axis] - min[axis]) / 0.12);
        if (highOpen[axis]) still = Math.min(still, (max[axis] - p[axis]) / 0.12);
      }
      const edges = p.filter(
        (value, axis) => Math.abs(value - min[axis]) < 1e-6 || Math.abs(value - max[axis]) < 1e-6,
      ).length;
      const inward = normalise(sub(middle, at));
      let depth = rough * noise(at, 7, seed);
      if (edges >= 2) depth += chip * Math.max(0, noise(at, 4.5, seed + 1) - 0.45) * 2;
      at = add(at, scale(inward, depth * Math.max(0, still)));
    }
    return at;
  };

  for (const name of options.faces ?? ALL_FACES) {
    const { axis, sign, right, up } = FACES[name];
    const u = right.findIndex((value) => value !== 0);
    const v = up.findIndex((value) => value !== 0);
    const across = right[u] > 0 ? grid[u] : [...grid[u]].reverse();
    const upwards = up[v] > 0 ? grid[v] : [...grid[v]].reverse();
    const map = options.uv?.(name) ?? { u: 0, v: 0, su: 1, sv: 1 };
    const positions = [];
    const uvs = [];
    const indices = [];
    for (const b of upwards) {
      for (const a of across) {
        const p = [0, 0, 0];
        p[axis] = sign > 0 ? max[axis] : min[axis];
        p[u] = a;
        p[v] = b;
        positions.push(shape(p));
        uvs.push([
          map.u + (a - across[0]) * right[u] * map.su,
          map.v + (upwards.at(-1) - b) * up[v] * map.sv,
        ]);
      }
    }
    const row = across.length;
    for (let j = 0; j + 1 < upwards.length; j++) {
      for (let i = 0; i + 1 < across.length; i++) {
        const k = j * row + i;
        indices.push(k, k + 1, k + row + 1, k, k + row + 1, k + row);
      }
    }
    const surface = name === '+y' ? (options.top ?? material) : material;
    mesh.add(surface, positions, smoothNormals(positions, indices), uvs, indices);
  }
  if (options.turn) turnLast(mesh, material, options.faces ?? ALL_FACES, grid, middle, options.turn);
}

/** Turns the vertices that the last call of `stone` added. */
function turnLast(mesh, material, faces, grid, middle, angles) {
  let count = 0;
  for (const name of faces) {
    const { right, up } = FACES[name];
    count +=
      grid[right.findIndex((value) => value !== 0)].length *
      grid[up.findIndex((value) => value !== 0)].length;
  }
  const part = mesh.parts.get(material);
  for (let i = part.positions.length - count; i < part.positions.length; i++) {
    part.positions[i] = add(middle, turn(sub(part.positions[i], middle), angles));
    part.normals[i] = turn(part.normals[i], angles);
  }
}

/** Cuts a simple polygon, counter-clockwise, into triangles. */
function earClip(polygon) {
  const area = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const rest = polygon.map((_, i) => i);
  const triangles = [];
  while (rest.length > 3) {
    const ear = rest.findIndex((b, i) => {
      const a = rest[(i + rest.length - 1) % rest.length];
      const c = rest[(i + 1) % rest.length];
      if (area(polygon[a], polygon[b], polygon[c]) <= 1e-9) return false;
      return rest.every((p) => {
        if (p === a || p === b || p === c) return true;
        const q = polygon[p];
        return (
          area(polygon[a], polygon[b], q) < -1e-9 ||
          area(polygon[b], polygon[c], q) < -1e-9 ||
          area(polygon[c], polygon[a], q) < -1e-9
        );
      });
    });
    if (ear < 0) throw new Error('A polygon could not be cut into triangles');
    triangles.push(rest[(ear + rest.length - 1) % rest.length], rest[ear]);
    triangles.push(rest[(ear + 1) % rest.length]);
    rest.splice(ear, 1);
  }
  triangles.push(...rest);
  return triangles;
}

/** A flat outline in x and y, counter-clockwise, given depth from z0 to z1. */
export function extrude(mesh, material, outline, z0, z1, { u = 0, v = 0 } = {}) {
  const triangles = earClip(outline);
  for (const [z, normal] of [
    [z1, [0, 0, 1]],
    [z0, [0, 0, -1]],
  ]) {
    mesh.add(
      material,
      outline.map(([x, y]) => [x, y, z]),
      outline.map(() => normal),
      outline.map(([x, y]) => [u + x * normal[2], v - y]),
      normal[2] > 0
        ? triangles
        : triangles.flatMap((_, i) => (i % 3 ? [] : triangles.slice(i, i + 3).reverse())),
    );
  }
  let along = 0;
  outline.forEach(([x0, y0], i) => {
    const [x1, y1] = outline[(i + 1) % outline.length];
    const length = Math.sqrt((x1 - x0) ** 2 + (y1 - y0) ** 2);
    if (length < 1e-6) return;
    const normal = [(y1 - y0) / length, (x0 - x1) / length, 0];
    mesh.add(
      material,
      [
        [x0, y0, z1],
        [x0, y0, z0],
        [x1, y1, z0],
        [x1, y1, z1],
      ],
      [normal, normal, normal, normal],
      [
        [u + along, v],
        [u + along, v + (z1 - z0)],
        [u + along + length, v + (z1 - z0)],
        [u + along + length, v],
      ],
      [0, 1, 2, 0, 2, 3],
    );
    along += length;
  });
}

/**
 * A round rod along a path of points, with a radius at each. The ends are closed. `segments` is the
 * number of sides.
 */
export function tube(mesh, material, path, radii, segments = 6) {
  const radius = (i) => (Array.isArray(radii) ? radii[i] : radii);
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  let along = 0;
  let side = null;
  path.forEach((point, i) => {
    const ahead = normalise(sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]));
    // Carried from ring to ring, so that the rod does not twist.
    const reference = side ?? (Math.abs(ahead[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
    side = normalise(sub(reference, scale(ahead, dot(reference, ahead))));
    const other = cross(ahead, side);
    if (i > 0) along += Math.sqrt(dot(sub(point, path[i - 1]), sub(point, path[i - 1])));
    for (let s = 0; s <= segments; s++) {
      const angle = (s / segments) * 2 * Math.PI;
      const out = add(scale(side, Math.cos(angle)), scale(other, Math.sin(angle)));
      positions.push(add(point, scale(out, radius(i))));
      normals.push(out);
      uvs.push([(s / segments) * 2 * Math.PI * radius(0), along]);
    }
  });
  const row = segments + 1;
  for (let i = 0; i + 1 < path.length; i++) {
    for (let s = 0; s < segments; s++) {
      const k = i * row + s;
      indices.push(k, k + 1, k + row + 1, k, k + row + 1, k + row);
    }
  }
  for (const [end, from] of [
    [0, 1],
    [path.length - 1, path.length - 2],
  ]) {
    const normal = normalise(sub(path[end], path[from]));
    const centre = positions.length;
    positions.push(path[end]);
    normals.push(normal);
    uvs.push([0, 0]);
    for (let s = 0; s <= segments; s++) {
      const rim = positions[end * row + s];
      positions.push(rim);
      normals.push(normal);
      uvs.push([rim[0] - path[end][0], rim[2] - path[end][2]]);
    }
    for (let s = 0; s < segments; s++) {
      const [a, b] = [centre + 1 + s, centre + 2 + s];
      indices.push(...(end === 0 ? [centre, b, a] : [centre, a, b]));
    }
  }
  mesh.add(material, positions, normals, uvs, indices);
}

/**
 * A shape turned on a lathe about the upright axis at `centre`. `profile` lists `[radius, y]` from
 * the bottom up on the outside, and back down on an inside. Each step of it has its own edge.
 */
export function lathe(mesh, material, profile, segments, centre = [0, 0, 0]) {
  let along = 0;
  for (let i = 0; i + 1 < profile.length; i++) {
    const [r0, y0] = profile[i];
    const [r1, y1] = profile[i + 1];
    const length = Math.sqrt((r1 - r0) ** 2 + (y1 - y0) ** 2);
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    for (let s = 0; s <= segments; s++) {
      const angle = (s / segments) * 2 * Math.PI;
      const c = Math.cos(angle);
      const d = -Math.sin(angle);
      const normal = normalise([((y1 - y0) / length) * c, (r0 - r1) / length, ((y1 - y0) / length) * d]);
      positions.push(add(centre, [r0 * c, y0, r0 * d]), add(centre, [r1 * c, y1, r1 * d]));
      normals.push(normal, normal);
      const round = (s / segments) * 2 * Math.PI * Math.max(r0, r1);
      uvs.push([round, -along], [round, -along - length]);
    }
    for (let s = 0; s < segments; s++) {
      const k = s * 2;
      if (r0 > 1e-6) indices.push(k, k + 2, k + 3);
      if (r1 > 1e-6) indices.push(k, k + 3, k + 1);
    }
    mesh.add(material, positions, normals, uvs, indices);
    along += length;
  }
}

/** A squashed ball: a skull, the knob of a bone. */
export function ellipsoid(mesh, material, centre, radii, segments = 10, rings = 7) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (let j = 0; j <= rings; j++) {
    const up = (j / rings - 0.5) * Math.PI;
    for (let i = 0; i <= segments; i++) {
      const round = (i / segments) * 2 * Math.PI;
      const at = [Math.cos(up) * Math.cos(round), Math.sin(up), -Math.cos(up) * Math.sin(round)];
      positions.push(add(centre, [at[0] * radii[0], at[1] * radii[1], at[2] * radii[2]]));
      normals.push(normalise([at[0] / radii[0], at[1] / radii[1], at[2] / radii[2]]));
      uvs.push([round * radii[0], -up * radii[1]]);
      if (i < segments && j < rings) {
        const k = j * (segments + 1) + i;
        if (j > 0) indices.push(k, k + 1, k + segments + 2);
        if (j + 1 < rings) indices.push(k, k + segments + 2, k + segments + 1);
      }
    }
  }
  mesh.add(material, positions, normals, uvs, indices);
}
