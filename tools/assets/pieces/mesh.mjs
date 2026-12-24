// Triangles collected by material, and the arithmetic that the shapes share. y is up, metres.

/** Deterministic noise, so that two builds give the same pieces. */
export function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export function normalise(a) {
  const length = Math.sqrt(dot(a, a));
  return length > 1e-12 ? scale(a, 1 / length) : [0, 1, 0];
}

/** Turns a point about the origin: first about x, then z, then y. Angles are in degrees. */
export function turn(point, { x = 0, y = 0, z = 0 }) {
  let [px, py, pz] = point;
  const rotate = (a, b, degrees) => {
    const angle = (degrees * Math.PI) / 180;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    return [a * c - b * s, a * s + b * c];
  };
  if (x) [py, pz] = rotate(py, pz, x);
  if (z) [px, py] = rotate(px, py, z);
  if (y) [pz, px] = rotate(pz, px, y);
  return [px, py, pz];
}

export class Mesh {
  /** One list of vertices and triangles for each material, in the order first used. */
  parts = new Map();

  add(material, positions, normals, uvs, indices) {
    let part = this.parts.get(material);
    if (!part) {
      part = { positions: [], normals: [], uvs: [], indices: [] };
      this.parts.set(material, part);
    }
    const first = part.positions.length;
    part.positions.push(...positions);
    part.normals.push(...normals);
    part.uvs.push(...uvs);
    for (const index of indices) part.indices.push(first + index);
  }

  get triangles() {
    let count = 0;
    for (const { indices } of this.parts.values()) count += indices.length / 3;
    return count;
  }
}

/**
 * The tangent of every vertex, as glTF wants it: along growing u, with `w` saying to which side the
 * normal map's up points. v grows downwards in a glTF picture, hence the sign.
 */
export function tangentsOf({ positions, normals, uvs, indices }) {
  const along = positions.map(() => [0, 0, 0]);
  const down = positions.map(() => [0, 0, 0]);
  for (let i = 0; i < indices.length; i += 3) {
    const corners = [indices[i], indices[i + 1], indices[i + 2]];
    const [a, b, c] = corners;
    const e1 = sub(positions[b], positions[a]);
    const e2 = sub(positions[c], positions[a]);
    const du1 = uvs[b][0] - uvs[a][0];
    const dv1 = uvs[b][1] - uvs[a][1];
    const du2 = uvs[c][0] - uvs[a][0];
    const dv2 = uvs[c][1] - uvs[a][1];
    const area = du1 * dv2 - du2 * dv1;
    if (Math.abs(area) < 1e-12) continue;
    const tu = scale(sub(scale(e1, dv2), scale(e2, dv1)), 1 / area);
    const tv = scale(sub(scale(e2, du1), scale(e1, du2)), 1 / area);
    for (const corner of corners) {
      along[corner] = add(along[corner], tu);
      down[corner] = add(down[corner], tv);
    }
  }
  return positions.map((_, i) => {
    const n = normals[i];
    let t = sub(along[i], scale(n, dot(n, along[i])));
    if (dot(t, t) < 1e-10) {
      const any = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      t = cross(any, n);
    }
    t = normalise(t);
    return [...t, dot(cross(n, t), down[i]) > 0 ? -1 : 1];
  });
}

/** Lays one mesh into another, turned about its own origin and then moved. */
export function place(mesh, part, angles, at) {
  for (const [material, { positions, normals, uvs, indices }] of part.parts) {
    mesh.add(
      material,
      positions.map((p) => add(turn(p, angles), at)),
      normals.map((n) => turn(n, angles)),
      uvs,
      indices,
    );
  }
}
