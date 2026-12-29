import * as pc from 'playcanvas';
import { readFileSync } from 'node:fs';
import { join as path } from 'node:path';
import { add, sub, dot, normalise as unit, scale, cross } from '../pieces/mesh.mjs';
export const dir = 'reports/hunter/';
export const measurements = process.env.REFIT ? dir : import.meta.dirname;
const { Idle: idle } = JSON.parse(readFileSync(path(measurements, 'pose.json')));
const sat = (v) => Math.max(0, Math.min(1, v)),
  smooth = (a, b, x) => {
    let t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
const mix = (a, b, t) => a.map((v, k) => v * (1 - t) + b[k] * t);
const m = new pc.Mat4();
const transform = (M, p) => M.transformPoint(new pc.Vec3(...p)).toArray();
function posed(p, weights) {
  const mat = new Array(16).fill(0);
  for (let [name, v] of Object.entries(weights))
    for (let i = 0; i < 16; i++) mat[i] += v * idle[name].pose[i];
  return transform(m.set(mat).invert(), p);
}
function combine(pairs) {
  const sorted = Object.entries(pairs)
    .filter(([, v]) => v > 0.0001)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  let sum = sorted.reduce((t, [, s]) => t + s, 0);
  return Object.fromEntries(sorted.map(([k, w]) => [k, w / sum]));
}
function join(a, b, t) {
  const w = {};
  for (let k in a) w[k] = (1 - t) * a[k];
  for (let k in b) w[k] = (w[k] ?? 0) + t * b[k];
  return combine(w);
}
function point(n) {
  return idle[n].world.slice(12, 15);
}

const centre = [0.315, 1.124, 0.254];
const vertical = unit([0.052, 1, 0.073]),
  lateral = unit(cross(vertical, [0.6, 0, 0.8])),
  forward = cross(lateral, vertical);
export function gear(p) {
  const delta = sub(p, centre),
    a = dot(delta, vertical),
    b = dot(delta, lateral),
    c = dot(delta, forward);
  // Up follows the Knight's shield hand, the curve opens on its local +Z.
  return [
    (0.79863551 * a - 0.60181502 * b) * 1.57,
    (-0.60181502 * a - 0.79863551 * b) * 1.57,
    -1.57 * c,
  ];
}
function leg([x, y, z], s, side) {
  const a = point('foot' + side),
    k = point('lowerleg' + side),
    h = point('upperleg' + side);
  const base = s > 0 ? [0.14, 0.12, -0.043] : [-0.255, 0.12, -0.019];
  const knee = s > 0 ? [0.11, 0.476, -0.066] : [-0.209, 0.476, -0.023];
  const hip = s > 0 ? [0.095, 0.9, -0.005] : [-0.137, 0.9, 0.008];
  const t = sat((y - 0.12) / 0.356),
    u = sat((y - 0.476) / 0.424);
  const pivot = mix(mix(base, knee, t), hip, u),
    dest = mix(mix(a, k, t), h, u);
  const ankle = smooth(0.093, 0.195, y),
    calf = smooth(0.365, 0.57, y),
    thigh = smooth(0.73, 0.98, y);
  const sole = smooth(0.165, 0.067, y),
    angle = sole * (s > 0 ? -0.44 : -0.09);
  const X = x - pivot[0],
    Z = z - pivot[2],
    c = Math.cos(angle),
    sn = Math.sin(angle);
  const dz = Z * c - X * sn;
  const width = 0.88 + 0.09 * calf;
  const q = [
    dest[0] + width * (X * c + Z * sn),
    y * 0.989 + 0.004,
    dest[2] + dz * width - 0.004 * sole - 0.12 * sole * Math.max(0, dz),
  ];
  const toe = sole * smooth(0.036, 0.131, dz);
  q[1] += 0.011 * toe + 0.006 * sole * smooth(-0.025, -0.075, dz);
  let w = join({ ['foot' + side]: 1 }, { ['lowerleg' + side]: 1 }, ankle);
  w = join(w, { ['upperleg' + side]: 1 }, calf);
  w = join(w, { hips: 1 }, thigh);
  w = join(w, { ['toes' + side]: 1 }, toe);
  return { p: q, w };
}
function arm(p, s, side) {
  const [, y, z] = p,
    right = s < 0;
  const shoulder = point('upperarm' + side),
    elbow = point('lowerarm' + side),
    wrist = point('wrist' + side);
  const top = right ? [-0.187, 1.38, 0.006] : [0.176, 1.374, -0.033];
  const bend = right ? [-0.25, 1.119, 0.045] : [0.269, 1.119, -0.052];
  const end = right ? [-0.298, 0.9, 0.085] : [0.302, 1.126, 0.15];
  const slot = point(right ? '1H_Sword' : '1H_Sword_Offhand');
  const e = right
    ? smooth(1.216, 1.04, y)
    : smooth(1.245, 1.107, y) * 0.84 + smooth(-0.06, 0.049, z) * 0.16;
  const g = right ? smooth(0.955, 0.823, y) : smooth(0.096, 0.211, z);
  function segment(a, b, c, d, thickness) {
    let dir = unit(sub(b, a)),
      towards = unit(sub(d, c)),
      f = dot(dir, towards);
    let v = cross(dir, towards),
      delta = sub(p, a);
    let a1 = dot(delta, dir),
      q = sub(delta, scale(dir, a1));
    let swung = add(q, add(cross(v, q), scale(cross(v, cross(v, q)), 1 / (1 + f))));
    return add(c, add(scale(swung, thickness), scale(sub(d, c), a1 / Math.hypot(...sub(b, a)))));
  }

  let up = segment(top, bend, shoulder, elbow, 0.91),
    lower = segment(bend, end, elbow, wrist, 0.91);
  let glove;
  if (right) {
    let [u, v, w] = sub(p, [-0.276, 0.81, 0.106]);
    // Tuck the fingertips round the drawing hand and knife rather than leaving them extended.
    const finger = smooth(0.812, 0.74, y);
    glove = add(
      slot,
      scale([u + 0.033 * finger, 0.88 * v + 0.021 * finger, w - 0.034 * finger], 0.93),
    );
  } else {
    const [u, v, w] = sub(p, centre);
    glove = add(slot, scale([u, 0.84 * v - 0.51 * w, 0.51 * v + 0.84 * w], 0.9));
  }
  let distal = mix(lower, glove, g);
  let q = mix(up, distal, e);
  let w = join({ ['upperarm' + side]: 1 }, { ['lowerarm' + side]: 1 }, e);
  w = join(
    w,
    { ['wrist' + side]: 1 },
    0.49 * (right ? smooth(1.0, 0.9, y) : smooth(0.044, 0.144, z)),
  );
  w = join(w, { ['hand' + side]: 1 }, g);
  return { p: q, w };
}
function fit(p, armIsland, quiver) {
  const [x, y, z] = p,
    ax = Math.abs(x),
    s = x < 0 ? -1 : 1,
    side = s > 0 ? '.l' : '.r';
  let q = [x * 0.973 + 0.008, y, z * 0.939 - 0.085 * x + 0.012];
  if (quiver) return { p: q, w: { chest: 1 } };
  const torso = smooth(0.942, 1.23, y);
  let w = join(join({ hips: 1 }, { spine: 1 }, smooth(0.86, 1.02, y)), { chest: 1 }, torso);
  const neck = smooth(1.474, 1.6, y) * smooth(0.162, 0.085, ax) * smooth(-0.202, -0.127, z);
  w = join(w, { head: 1 }, neck);
  let limb = smooth(0.11, 0.226, ax) * smooth(1.538, 1.314, y);
  if (y < 1.231) limb = armIsland ? 1 : 0;
  else if (!armIsland)
    limb *= smooth(1.2, 1.24, y) + smooth(0.147, 0.246, ax) * (1 - smooth(1.2, 1.24, y));
  limb *= smooth(-0.203, -0.105, z) * smooth(1.515, 1.396, y);
  if (limb) {
    let a = arm(p, s, side);
    q = mix(q, a.p, limb);
    w = join(w, a.w, limb);
  }
  let legShare = smooth(0.973, 0.723, y) * (1 - limb);
  if (legShare > 0) {
    const flap =
      smooth(0.139, 0.031, ax) * smooth(0.61, 0.74, y) * smooth(0.057, 0.12, Math.abs(z));
    const legFit = leg(p, s, side);
    q = mix(q, legFit.p, legShare * (1 - 0.82 * flap));
    w = join(w, legFit.w, legShare * (1 - 0.82 * flap));
  }
  return { p: q, w };
}
export function fitSurface(positions, indices, parts) {
  // Share weights at UV seams and where the mantle meets the body.
  const ids = new Map(),
    vertices = [],
    adj = [],
    local = positions.map((p) => {
      const k = p.join(',');
      if (!ids.has(k)) {
        ids.set(k, vertices.length);
        vertices.push(p);
        adj.push(new Set());
      }
      return ids.get(k);
    });
  const verticesOf = (name) => {
    const { start, end } = parts.find((part) => part.name === name);
    return new Set(local.slice(start, end));
  };
  const quiver = verticesOf('Hunter_Quiver');
  const sheath = verticesOf('Hunter_Sheathed');
  for (let i = 0; i < indices.length; i++) {
    const a = local[indices[i]],
      b = local[indices[i % 3 === 2 ? i - 2 : i + 1]];
    if (Math.hypot(...sub(vertices[a], vertices[b])) > 0.139) continue;
    adj[a].add(b);
    adj[b].add(a);
  }
  // Below the armpits, follow connected triangles from the hands to avoid pulling the belt
  // along with the forearms where they lie close to the torso in the sculpt.
  const arms = new Set();
  const pool = new Set(
    vertices
      .map((p, i) => i)
      .filter((i) => vertices[i][1] < 1.231 && vertices[i][1] > 0.69 && !quiver.has(i)),
  );
  while (pool.size) {
    const island = new Set([pool.values().next().value]);
    for (let i of island) {
      pool.delete(i);
      for (let n of adj[i]) if (pool.has(n)) island.add(n);
    }
    const arm = [...island].some((i) => {
      let [x, y, z] = vertices[i];
      return (x < -0.301 && y > 0.77) || (x > 0.31 && z > 0.205);
    });
    if (arm) for (let i of island) arms.add(i);
  }
  let fitted = vertices.map((p, i) =>
    sheath.has(i)
      ? { p: [p[0] * 0.973 + 0.008, p[1], p[2] * 0.939 - 0.085 * p[0] + 0.012], w: { hips: 1 } }
      : fit(p, arms.has(i), quiver.has(i)),
  );
  for (let j = 0; j < 4; j++) {
    fitted = fitted.map(({ p, w }, i) => {
      const [x, y, z] = vertices[i];
      if (
        y < 0.11 ||
        y > 1.54 ||
        sheath.has(i) ||
        quiver.has(i) ||
        !adj[i].size ||
        (x > 0.25 && z > 0.193) ||
        (x < -0.25 && y > 0.72 && y < 0.85)
      )
        return { p, w };
      const others = Array.from(adj[i], (k) => fitted[k]);
      const other = {};
      for (let b of others)
        for (let [n, v] of Object.entries(b.w)) other[n] = (other[n] ?? 0) + v / others.length;
      let dest = scale(others.map((o) => o.p).reduce(add, [0, 0, 0]), 1 / others.length);
      const joint = Math.max(
        smooth(0.12, 0.02, Math.abs(y - 0.476)),
        smooth(0.155, 0.03, Math.abs(y - 0.852)),
        smooth(0.215, 0.05, Math.abs(y - 1.225)) * smooth(0.121, 0.208, Math.abs(x)),
      );
      return { p: mix(p, dest, 0.22 * joint), w: join(w, other, 0.38) };
    });
  }
  const result = fitted.map(({ p, w }) => ({ p: posed(p, w), w }));
  return local.map((i) => result[i]);
}
