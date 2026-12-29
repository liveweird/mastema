import { join as path } from 'node:path';
import * as pc from 'playcanvas';
import { readFileSync } from 'node:fs';
import { add, sub, dot, normalise as unit, scale, cross } from '../pieces/mesh.mjs';
export const dir = 'reports/rogue/';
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

// The approved sculpt holds the knives with their tips down. Rotate each fist
// and its grip together into the original animated hand slot.
const grips = [
  [-0.43, 0.857, 0.054],
  [0.436, 0.857, 0.054],
];
const knives = ['Knife', 'Knife_Offhand'];
const frames = grips.map((origin, i) => {
  const up = unit(i ? [0.27, -0.4, 1] : [-0.21, -0.37, 1]);
  const lateral = unit(cross([0, 1, 0], up)),
    vertical = unit(cross(up, lateral));
  const M = new pc.Mat4().set(idle[knives[i]].world);
  const local = (p) => {
    let d = sub(p, origin);
    return [dot(d, vertical), dot(d, up), dot(d, lateral)].map((c) => (c * 0.89) / 0.5844);
  };
  return { local, world: (p) => transform(M, local(p)) };
});
export function gear(name, positions) {
  return positions.map(frames[knives.indexOf(name)].local);
}
function leg([x, y, z], s, side) {
  const a = point('foot' + side),
    k = point('lowerleg' + side),
    h = point('upperleg' + side);
  const base = s > 0 ? [0.424, 0.12, -0.056] : [-0.44, 0.12, -0.074];
  const knee = [s * 0.337, 0.487, s > 0 ? 0.015 : 0.002],
    hip = [s * 0.18, 0.917, s > 0 ? 0.04 : 0.03];
  const v = sat((y - 0.12) / 0.367),
    u = sat((y - 0.487) / 0.43);
  const pivot = mix(mix(base, knee, v), hip, u),
    dest = mix(mix(a, k, v), h, u);
  const ankle = smooth(0.08, 0.195, y),
    calf = smooth(0.37, 0.588, y),
    thigh = smooth(0.77, 0.994, y);
  const sole = smooth(0.185, 0.073, y),
    toe = smooth(0.015, 0.115, z) * sole;
  let width = 0.84 + 0.08 * calf;
  let q = [dest[0] + (x - pivot[0]) * width, y * 0.983 + 0.004, dest[2] + (z - pivot[2]) * width];
  q[2] += sole * (-0.011 - 0.155 * (z + 0.055));
  q[1] += 0.009 * toe + 0.003 * sole * smooth(-0.087, -0.149, z);
  let w = join({ ['foot' + side]: 1 }, { ['lowerleg' + side]: 1 }, ankle);
  w = join(w, { ['upperleg' + side]: 1 }, calf);
  w = join(w, { hips: 1 }, thigh);
  w = join(w, { ['toes' + side]: 1 }, toe);
  return { p: q, w };
}
function arm(p, s, side) {
  const y = p[1];
  const wrist = point('wrist' + side),
    elbow = point('lowerarm' + side),
    shoulder = point('upperarm' + side);
  const top = [s * 0.223, 1.426, 0.061],
    bend = [s * 0.337, 1.187, s < 0 ? 0.041 : 0.022],
    end = [s * 0.428, 0.952, 0.051];
  const hand = frames[+(s > 0)];
  const e = smooth(1.287, 1.112, y),
    g = smooth(0.994, 0.909, y);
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

  const up = segment(top, bend, shoulder, elbow, 0.91),
    lower = segment(bend, end, elbow, wrist, 0.88);
  let q = mix(mix(up, lower, e), hand.world(p), g);
  let w = join({ ['upperarm' + side]: 1 }, { ['lowerarm' + side]: 1 }, e);
  w = join(w, { ['wrist' + side]: 1 }, 0.52 * smooth(1.055, 0.964, y));
  w = join(w, { ['hand' + side]: 1 }, g);
  return { p: q, w };
}
function fit(p, isolatedArm) {
  const [x, y, z] = p,
    ax = Math.abs(x),
    s = x < 0 ? -1 : 1,
    side = s > 0 ? '.l' : '.r';
  const upper = smooth(0.994, 1.343, y),
    spine = smooth(0.86, 1.054, y);
  let core = [x * 0.947, y, z * 0.92 - 0.064 - 0.086 * x];
  let w = join(join({ hips: 1 }, { spine: 1 }, spine), { chest: 1 }, upper);
  const hood = smooth(1.462, 1.612, y) * smooth(0.24, 0.114, ax);
  w = join(w, { head: 1 }, hood);
  let armShare = smooth(0.16, 0.259, ax) * smooth(1.546, 1.339, y) * smooth(0.69, 0.761, y);
  if (y < 1.225) armShare = isolatedArm ? 1 : 0;
  if (armShare) {
    let limb = arm(p, s, side);
    core = mix(core, limb.p, armShare);
    w = join(w, limb.w, armShare);
  }
  let legShare = smooth(1.01, 0.777, y) * (1 - armShare);
  const flap =
    smooth(-0.07, -0.14, z) * smooth(0.233, 0.117, ax) +
    smooth(0.106, 0.13, z) * smooth(0.107, 0.047, ax);
  if (y < 1.02 && y > 0.474 && flap > 0) {
    legShare *= 1 - flap;
    let fall = smooth(0.95, 0.55, y) * flap;
    w = join(w, { root: 1 }, fall * 0.64);
    core[2] += fall * (z > 0 ? 0.064 : -0.05);
  }
  if (legShare) {
    const limb = leg(p, s, side);
    core = mix(core, limb.p, legShare);
    w = join(w, limb.w, legShare);
  }
  return { p: core, w };
}
// Share a single set of weights across coincident UV, hood and cape seams.
export function fitSurface(positions, indices) {
  let ids = new Map(),
    vertices = [],
    adj = [],
    local = positions.map((p) => {
      let k = p.join(',');
      if (!ids.has(k)) {
        ids.set(k, vertices.length);
        vertices.push(p);
        adj.push(new Set());
      }
      return ids.get(k);
    });
  for (let i = 0; i < indices.length; i++) {
    let a = local[indices[i]],
      b = local[indices[i % 3 === 2 ? i - 2 : i + 1]];
    if (Math.hypot(...sub(vertices[a], vertices[b])) > 0.154) continue;
    adj[a].add(b);
    adj[b].add(a);
  }
  // Below the armpits the forearms and fists are separate islands. Do not bind
  // any vertex on a wide trouser fold to a passing arm.
  const arms = new Set();
  const unseen = new Set(vertices.map((p, i) => i).filter((i) => vertices[i][1] < 1.225));
  while (unseen.size) {
    let group = new Set([unseen.values().next().value]);
    for (let i of group) {
      unseen.delete(i);
      for (let n of adj[i]) if (unseen.has(n)) group.add(n);
    }
    if (
      [...group].some(
        (i) => Math.abs(vertices[i][0]) > 0.4 && Math.abs(vertices[i][1] - 0.86) < 0.06,
      )
    ) {
      for (let i of group) arms.add(i);
    }
  }
  let fitted = vertices.map((p, i) => fit(p, arms.has(i)));
  for (let j = 0; j < 4; j++) {
    fitted = fitted.map(({ p, w }, i) => {
      let [x, y] = vertices[i],
        ax = Math.abs(x);
      if (y < 0.103 || y > 1.627 || !adj[i].size || (ax > 0.361 && y > 0.74 && y < 0.927))
        return { p, w };
      let others = Array.from(adj[i], (k) => fitted[k]);
      let other = {};
      for (let b of others)
        for (let [name, v] of Object.entries(b.w))
          other[name] = (other[name] ?? 0) + v / others.length;
      let dest = scale(others.map((o) => o.p).reduce(add, [0, 0, 0]), 1 / others.length);
      let atJoint = Math.max(
        smooth(0.12, 0.01, Math.abs(y - 0.48)),
        smooth(0.21, 0.02, Math.abs(y - 0.844)),
        smooth(0.244, 0.047, Math.abs(y - 1.245)) * smooth(0.118, 0.214, ax),
      );
      return { p: mix(p, dest, 0.22 * atJoint), w: join(w, other, 0.38) };
    });
  }
  let result = fitted.map(({ p, w }) => ({ p: posed(p, w), w }));
  return local.map((i) => result[i]);
}
