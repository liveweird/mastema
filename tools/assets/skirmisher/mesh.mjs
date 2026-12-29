// Sculpt in the neutral pose of the Adventurers rig. All coordinates are in the space of
// the skin's original inverse binds. The look stretches the segments between these joints.
import { add, cross, dot, normalise, scale, sub, tangentsOf } from '../pieces/mesh.mjs';
import { exposureAt } from './creases.mjs';
import { uv } from './paint.mjs';

export const mix = (a, b, t) => add(scale(a, 1 - t), scale(b, t));

// Warm grime collects in folds. Pale, callused ridges on the limbs break up
// the broad green planes, particularly where the skin crosses a tendon.
function pigment({ tile, v }, [x, y, z], value) {
  const hollow = 1 - value;
  const open = value * value;
  const crease = 0.075 + 0.925 * open * open;
  const warm = 1 - 0.19 * hollow;
  if (tile === 'eye' || tile === 'bone') return [0.85, 0.82, 0.77];
  if (tile === 'claw' || tile === 'talon') {
    const horn = tile === 'talon' ? 0.31 + 0.68 * (1 - v) : 0.16 + 0.78 * (1 - v) ** 2;
    return [horn, 0.92 * horn, 0.74 * horn];
  }
  if (tile === 'foot' || tile === 'toe') {
    // Match the leg at the ankle seam, then warm the callused pads.
    const pad = tile === 'toe' ? 1 : 1 - v;
    const hide = crease + pad * (0.25 - 0.29 * crease);
    return [hide, hide * warm * (1 - 0.09 * pad), hide * warm * warm * (1 - 0.14 * pad)];
  }
  if (tile === 'palm') {
    const hide = 0.24 + 0.59 * crease;
    return [hide, hide * 0.94 * warm, hide * 0.85 * warm];
  }
  if (tile === 'socket') return [0.38, 0.32, 0.28];
  let tone = crease;
  if (['leather', 'wrap', 'rag', 'brass'].includes(tile)) tone = 0.47 + 0.53 * value;
  if (tile === 'skin' && y < 1.225 && z > 0) {
    const groove = Math.max(0, 1 - Math.abs(x) / 0.07);
    tone *= 1 - 0.58 * groove;
  }
  if (tile === 'ear' || tile === 'lip') tone = 0.22 + 0.78 * open;
  return [tone, tone * warm, tone * warm * warm];
}

// A sequence of centres of rotation. The first and last bones take the whole tip.
export function blend(x, first, ...bends) {
  let previous = first;
  for (const [at, radius, next] of bends) {
    if (x <= at - radius) return { [previous]: 1 };
    if (x < at + radius) {
      const t = (x - at + radius) / (2 * radius);
      return { [previous]: 1 - t, [next]: t };
    }
    previous = next;
  }
  return { [previous]: 1 };
}

// Each patch has a UV seam at its back. Smooth across this seam, then bring back
// a share of each face normal to keep the planes of the sculpt visible in low light.
export function surface() {
  const positions = [],
    normals = [],
    uvs = [],
    indices = [],
    tiles = [],
    influences = [];
  // A cut in a loft can be continued by another loft with a different UV
  // chart. The two sides of the cut share points by reference, not proximity.
  const joins = new Map();
  // The foot branches into separate toe charts. Average only shared
  // boundary points, so the crests and nails retain their own facets.
  const smooth = new Set();
  function smoothRing(ring) {
    for (const point of ring) smooth.add(point);
  }
  function patch(
    tile,
    rows,
    { weights, flip = false, soft = 0.5, loop = false, omit, mirrorU = false, rim } = {},
  ) {
    const cols = rows[0].length;
    const points = rows.flat();
    const start = points.length;
    if (rim) {
      if (rim.length !== 2 * (cols - 1)) throw new Error('Expected two rim edges per segment');
      points.push(...rim, rim[0]);
    }
    const cut = new Set();
    const faces = [];
    const sums = points.map(() => [0, 0, 0]);
    const seam = (i) =>
      i >= start
        ? i === points.length - 1
          ? start
          : i
        : loop && i % cols === cols - 1
          ? i - cols + 1
          : i;
    const triangle = (a, b, c) => {
      if (flip) [a, c] = [c, a];
      const n = cross(sub(points[b], points[a]), sub(points[c], points[a]));
      if (dot(n, n) < 1e-18) return;
      const corners = [a, b, c];
      for (const i of corners) sums[seam(i)] = add(sums[seam(i)], n);
      faces.push({ corners, normal: normalise(n) });
    };
    if (rim) {
      // Join each pair of edges at the rim to one edge of the first ring.
      for (let i = 0; i < cols - 1; i++) {
        const a = start + 2 * i;
        triangle(a, a + 1, i);
        triangle(i, a + 1, i + 1);
        triangle(a + 1, a + 2, i + 1);
      }
    }
    for (let j = 1; j < rows.length; j++)
      for (let i = 0; i < cols - 1; i++) {
        const a = (j - 1) * cols + i;
        const b = a + 1,
          c = a + cols,
          d = c + 1;
        if (omit?.(j - 1, i)) {
          for (const index of [a, b, c, d]) cut.add(index);
          continue;
        }
        if (
          dot(sub(points[a], points[d]), sub(points[a], points[d])) <
          dot(sub(points[b], points[c]), sub(points[b], points[c]))
        ) {
          triangle(a, b, d);
          triangle(a, d, c);
        } else {
          triangle(a, b, c);
          triangle(c, b, d);
        }
      }
    if (rim)
      for (let j = 0; j < rim.length; j++) {
        const joint = joins.get(rim[j]);
        if (!joint) throw new Error('Missing edge of a loft opening');
        const normal = normalise(add(joint.sum, sums[start + j]));
        for (const index of joint.corners) normals[index] = normal;
        joint.normal = normal;
      }
    for (const { corners, normal } of faces)
      for (const i of corners) {
        const p = points[seam(i)],
          row = Math.floor(i / cols);
        const n = normalise(sums[seam(i)]);
        const edge = i >= start ? joins.get(p) : null;
        const amount = typeof soft === 'function' ? soft(p, row) : soft;
        const shade = edge
          ? edge.normal
          : dot(n, normal) > 0.12
            ? normalise(mix(normal, n, amount))
            : normal;
        const influence = edge
          ? edge.weights
          : typeof weights === 'function'
            ? weights(p, row, i % cols)
            : weights;
        if (cut.has(i)) {
          if (!joins.has(p)) joins.set(p, { sum: sums[seam(i)], weights: influence, corners: [] });
          joins.get(p).corners.push(positions.length);
        }
        positions.push(p);
        normals.push(shade);
        const u = edge ? (i - start) / rim.length : (i % cols) / (cols - 1);
        const v = edge ? 1 : (rows.length - 1 - row) / (rows.length - 1 + (rim ? 1 : 0));
        tiles.push({ tile, v });
        uvs.push(uv(tile, mirrorU ? Math.min(u, 1 - u) : u, v));
        indices.push(indices.length);
        if (weights) influences.push(influence);
      }
  }

  // Profiles run bottom to top. The first two directions set the cross section.
  function loft(tile, sides, profile, options = {}) {
    const { firstRing, across = [1, 0, 0], front = [0, 0, 1], shape = (p) => p } = options;
    const rows = profile.map(([x, y, z, w, d], j) =>
      Array.from({ length: sides + 1 }, (_, i) => {
        const a = ((i % sides) / sides - 0.5) * Math.PI * 2;
        const point = add(
          [x, y, z],
          add(scale(across, w * Math.sin(a)), scale(front, d * Math.cos(a))),
        );
        return shape(point, firstRing ? j + 1 : j, Math.sin(a), Math.cos(a));
      }),
    );
    if (firstRing) {
      if (firstRing.length !== sides) throw new Error('Wrong number of points on first ring');
      rows.unshift([...firstRing, firstRing[0]]);
    }
    patch(tile, rows, { ...options, loop: true });
    return rows;
  }
  function finish(doc, material, joints) {
    if (smooth.size) {
      const sums = new Map();
      positions.forEach((point, i) => {
        if (smooth.has(point)) sums.set(point, add(sums.get(point) ?? [0, 0, 0], normals[i]));
      });
      positions.forEach((point, i) => {
        if (smooth.has(point)) normals[i] = normalise(sums.get(point));
      });
    }
    const attribute = (name, kind, array) => {
      const data = doc
        .createAccessor()
        .setBuffer(doc.getRoot().listBuffers()[0])
        .setType(kind)
        .setArray(array);
      if (name) primitive.setAttribute(name, data);
      else primitive.setIndices(data);
    };
    const primitive = doc.createPrimitive().setMaterial(material);
    const tangents = tangentsOf({ positions, normals, uvs, indices });
    attribute('POSITION', 'VEC3', new Float32Array(positions.flat()));
    attribute('NORMAL', 'VEC3', new Float32Array(normals.flat()));
    attribute('TANGENT', 'VEC4', new Float32Array(tangents.flat()));
    attribute('TEXCOORD_0', 'VEC2', new Float32Array(uvs.flat()));
    attribute(null, 'SCALAR', new Uint16Array(indices));
    if (joints) {
      // Dirt settles in the creases of the sculpt. Tint each vertex in linear
      // colour so the same patch of hide can look different on each muscle.
      const open = exposureAt(positions, normals, indices);
      const stain = new Uint8Array(positions.length * 3);
      open.forEach((value, i) => {
        stain.set(
          pigment(tiles[i], positions[i], value).map((c) => Math.round(255 * c)),
          3 * i,
        );
      });
      attribute('COLOR_0', 'VEC3', stain);
      primitive.getAttribute('COLOR_0').setNormalized(true);
      if (influences.length !== positions.length)
        throw new Error('Part of the skirmisher has no skin');
      const bones = new Uint8Array(4 * positions.length),
        shares = new Float32Array(bones.length);
      influences.forEach((weights, i) => {
        const entries = Object.entries(weights);
        if (entries.length > 4 || Math.abs(entries.reduce((s, [, w]) => s + w, 0) - 1) > 1e-5)
          throw new Error('Bad skin weights');
        entries.forEach(([name, w], k) => {
          if (!joints.has(name)) throw new Error('Unknown joint ' + name);
          bones[i * 4 + k] = joints.get(name);
          shares[i * 4 + k] = w;
        });
      });
      attribute('JOINTS_0', 'VEC4', bones);
      attribute('WEIGHTS_0', 'VEC4', shares);
    }
    return primitive;
  }
  return { patch, loft, smoothRing, finish };
}
