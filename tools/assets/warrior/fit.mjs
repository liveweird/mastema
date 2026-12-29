import * as pc from 'playcanvas';
import { readFileSync } from 'node:fs';
import { add, sub, dot, normalise as unit, scale, cross } from '../pieces/mesh.mjs';
export const dir = 'reports/warrior/';
const { Idle: idle } = JSON.parse(readFileSync('tools/assets/warrior/pose.json'));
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
function leg(p, s, side) {
  const [x, y, z] = p;
  let k = point('lowerleg' + side),
    a = point('foot' + side),
    h = point('upperleg' + side);
  const hip = smooth(0.74, 0.97, y),
    knee = smooth(0.43, 0.64, y),
    ankle = smooth(0.105, 0.205, y);
  const sole = smooth(0.15, 0.06, y);
  const center = s > 0 ? [0.273, 0.106, -0.041] : [-0.233, 0.106, -0.027];
  const shin = s > 0 ? [0.226, 0.55, 0.013] : [-0.17, 0.55, 0.037];
  const thigh = s > 0 ? [0.14, 0.865, 0.015] : [-0.097, 0.865, 0.034];
  let pivot = mix(mix(center, shin, sat((y - 0.128) / 0.408)), thigh, sat((y - 0.55) / 0.306));
  let dest = mix(mix(a, k, sat((y - 0.12) / 0.413)), h, sat((y - 0.533) / 0.332));
  let width = 0.9 + 0.07 * hip;
  let py =
    y < 0.12
      ? y * 0.96 + 0.002
      : y < 0.533
        ? 0.117 + (y - 0.12) * 0.834
        : 0.461 + (y - 0.533) * 1.21;
  let toe = smooth(-0.015, 0.082, z) * sole;
  let q = [dest[0] + (x - pivot[0]) * width, py, dest[2] + (z - pivot[2]) * width];
  q[2] -= 0.006 * sole + 0.12 * sole * Math.max(0, z);
  q[1] += 0.011 * toe * smooth(0.068, 0.175, z);
  let w = join({ ['foot' + side]: 1 }, { ['lowerleg' + side]: 1 }, ankle);
  w = join(w, { ['upperleg' + side]: 1 }, knee);
  w = join(w, { hips: 1 }, hip);
  w = join(w, { ['toes' + side]: 1 }, toe);
  return { p: q, w };
}
const pivotR = [-0.344, 0.818, 0.0];
const pivotL = [0.326, 1.05, 0.05];
function arm(p, s, side) {
  const [x, y, z] = p;
  let wrist = point('wrist' + side),
    elbow = point('lowerarm' + side),
    shoulder = point('upperarm' + side);
  let slot = point('handslot' + side);
  const right = s < 0;
  let top = right ? [-0.194, 1.365, -0.025] : [0.223, 1.385, -0.021];
  let bend = right ? [-0.286, 1.14, -0.069] : [0.316, 1.19, -0.044];
  let end = right ? [-0.346, 0.921, -0.004] : [0.331, 1.109, 0.011];
  let hand = right ? pivotR : pivotL;
  let e = smooth(bend[1] + 0.077, bend[1] - 0.079, y),
    g = smooth(end[1] + 0.055, end[1] - 0.042, y);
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
  let up = segment(top, bend, shoulder, elbow, 0.92);
  let lower = segment(bend, end, elbow, wrist, 0.85);
  let glove = add(slot, scale(sub(p, hand), right ? 0.89 : 0.82));
  if (right) {
    let [a, b, c] = sub(p, hand);
    glove = add(slot, scale([a, b * 0.9 + c * 0.44, c * 0.9 - b * 0.44], 0.88));
  }
  if (!right) {
    const center = add(wrist, scale([x - 0.326, y - 1.06, z - 0.04], 0.56));
    const shift = add(point('hand.l'), [0.008, 0.007, 0]);
    glove = add(shift, scale(sub(center, wrist), 0.92));
  }
  let distal = mix(lower, glove, g);
  let q = mix(up, distal, e);
  let pauldron = smooth(1.295, 1.46, y);
  q = mix(q, [x * 0.96, y, z - x * 0.086 + 0.027], pauldron);
  let w = join({ ['upperarm' + side]: 1 }, { ['lowerarm' + side]: 1 }, e);
  w = join(w, { ['wrist' + side]: 1 }, 0.44 * smooth(end[1] + 0.1, end[1], y));
  w = join(w, { ['hand' + side]: 1 }, g);
  return { p: q, w };
}
function fit([x, y, z], part, tag) {
  let sign = x < 0 ? -1 : 1,
    side = sign === 1 ? '.l' : '.r';
  let chest = smooth(1.03, 1.22, y),
    spine = smooth(0.89, 1.025, y);
  let core = [x * 0.977, y, z - 0.087 * x + 0.013];
  if (part === 'Helmet') return { p: core, w: { head: 1 } };
  if (part === 'Cape') {
    let flap = smooth(0.948, 0.35, y),
      edge = smooth(0, 0.26, Math.abs(x));
    let w = join({ hips: 1 }, { ['upperleg' + side]: 1 }, (0.38 + 0.28 * edge) * flap);
    let left = smooth(-0.089, 0.112, x);
    w = join(w, { 'upperleg.l': left, 'upperleg.r': 1 - left }, flap * 0.22);
    w = join(w, { root: 1 }, smooth(0.83, 0.095, y) * 0.925);
    return { p: [x * 0.93, y + 0.01 + 0.041 * flap, z - 0.07 * x - 0.018 - 0.108 * flap], w };
  }
  let w = join(join({ hips: 1 }, { spine: 1 }, spine), { chest: 1 }, chest);
  let legShare =
    tag === 'leg' ? 1 : smooth(0.978, 0.816, y) * smooth(0.028, 0.116, Math.abs(x - 0.022));
  let armShare =
    tag === 'arm'
      ? 1
      : smooth(0.146, 0.249, Math.abs(x)) * smooth(1.58, 1.432, y) * smooth(1.05, 1.216, y);
  if (tag === 'arm') legShare = 0;
  if (tag === 'skirt') legShare = 0;
  if (legShare) {
    let limb = leg([x, y, z], sign, side);
    core = mix(core, limb.p, legShare);
    w = join(w, limb.w, legShare);
  }
  if (armShare) {
    let limb = arm([x, y, z], sign, side);
    core = mix(core, limb.p, armShare);
    w = join(w, limb.w, armShare * (1 - 0.36 * smooth(1.32, 1.51, y)));
  }
  return { p: core, w };
}
export function fitSurface(positions, indices, part) {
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
    adj[a].add(b);
    adj[b].add(a);
  }
  let tags = [];
  function flood(y, decide) {
    let unseen = new Set(vertices.map((p, i) => i).filter((i) => vertices[i][1] < y));
    while (unseen.size) {
      let set = new Set([unseen.values().next().value]);
      for (let a of set) {
        unseen.delete(a);
        for (let n of adj[a]) if (unseen.has(n)) set.add(n);
      }
      let minY = Math.min(...[...set].map((i) => vertices[i][1]));
      let tag = decide(minY, set.size);
      if (tag) for (let i of set) tags[i] = tag;
    }
  }
  if (part === 'Body') {
    flood(1.208, (v, n) => (v > 0.64 && n > 30 ? 'arm' : null));
    flood(0.835, (v) => (v < 0.05 ? 'leg' : null));
    flood(0.916, (v, n) => (v > 0.56 && n < 85 ? 'skirt' : null));
  }
  let fitted = vertices.map((p, i) => fit(p, part, tags[i]));
  for (let j = 0; j < 3; j++) {
    fitted = fitted.map(({ p, w }, i) => {
      let [x, y] = vertices[i];
      if (part === 'Helmet' || y < 0.113 || part === 'Cape') return { p, w };
      let others = Array.from(adj[i], (k) => fitted[k]);
      let other = {};
      for (let b of others)
        for (let [name, v] of Object.entries(b.w))
          other[name] = (other[name] ?? 0) + v / others.length;
      let dest = scale(others.map((o) => o.p).reduce(add, [0, 0, 0]), 1 / others.length);
      let atJoint = Math.max(
        smooth(0.09, 0.01, Math.abs(y - 0.53)),
        smooth(0.11, 0.01, Math.abs(y - 0.84)),
        smooth(0.17, 0.03, Math.abs(y - 1.225)) * smooth(0.128, 0.25, Math.abs(x)),
      );
      return { p: mix(p, dest, 0.14 * atJoint), w: join(w, other, 0.4) };
    });
  }
  let result = fitted.map(({ p, w }) => ({ p: posed(p, w), w, desired: p }));
  return local.map((i) => result[i]);
}
export function gear(name, positions) {
  let sword = name === 'Sword';
  let up = sword ? unit([-0.174, -0.512, 0.842]) : unit([-0.104, 0.654, 0.065]);
  let across = sword ? unit([-0.8, 0.6, -0.03]) : unit([0.354, 0.037, -0.24]);
  let ahead = unit(cross(across, up));
  across = unit(cross(up, ahead));
  let anchor = sword ? pivotR : [0.32, 1.044, 0.111];
  return positions.map((p) => {
    let v = sub(p, anchor);
    if (sword) return [dot(v, across) * 1.37, dot(v, up) * 1.14, dot(v, ahead) * 1.4];
    return [dot(v, across) * 1.79, dot(v, up) * 1.79, dot(v, ahead) * 1.64 + 0.047];
  });
}
