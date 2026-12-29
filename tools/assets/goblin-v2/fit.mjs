import { pose, world, groups, vert, next, parts, project } from './setup.mjs';
import { add, sub, cross, dot, normalise as unit, scale } from '../pieces/mesh.mjs';
import { Mat4 } from 'playcanvas';
const sat = (v) => Math.min(1, Math.max(0, v)),
  ramp = (a, b, x) => sat((x - a) / (b - a)),
  sm = (a, b, x) => {
    const t = ramp(a, b, x);
    return t * t * (3 - 2 * t);
  };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// Keep the four strongest influences allowed by the skinned mesh.
function normalize(o) {
  const list = Object.entries(o)
    .filter(([, v]) => v > 0.0001)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  const sum = list.reduce((s, [, v]) => s + v, 0);
  return Object.fromEntries(list.map(([k, v]) => [k, v / sum]));
}
function join(a, b, t) {
  const o = {};
  for (const k in a) o[k] = a[k] * (1 - t);
  for (const k in b) o[k] = (o[k] || 0) + b[k] * t;
  return normalize(o);
}
function matrix(w) {
  const m = new Array(16).fill(0);
  for (const [name, v] of Object.entries(w)) for (let i = 0; i < 16; i++) m[i] += v * pose[name][i];
  return new Mat4().set(m);
}
const blend = (a, b, t) => ({ q: mix(a.q, b.q, t), w: join(a.w, b.w, t) });
const bound = (p, w) => ({ q: scale(project(matrix(w), p), 0.585), w });
// Locate the arms and legs by connectivity so a low hand does not join the thigh.
const tags = [];
for (const s of [-1, 1]) {
  const arm = groups((x, y, z, i) => s * x > 0.173 && y < 0.85 && parts[i] === 'Body').find((g) =>
    g.some((i) => vert[i][1] > 0.4 && vert[i][1] < 0.52 && s * vert[i][0] > 0.425),
  );
  const leg = groups((x, y, z, i) => s * x > 0.1 && y < 0.412 && parts[i] === 'Body')[0];
  if (!arm || !leg) throw new Error('Expected the V2 arm and leg on each side');
  for (const i of arm) tags[i] = 'arm';
  for (const i of leg) tags[i] = 'leg';
}
for (const g of groups(() => true).slice(1))
  if (g.length < 25) for (const i of g) tags[i] = vert[i][1] > 0.8 ? 'teeth' : 'arm';
// Derive the exact translation and basis of the two grips in the approved static mesh.
function grip(right) {
  const axis = unit(right ? [-0.274, -0.17, 1] : [-0.5, 0.06, 0.86]);
  const across = unit(cross(axis, right ? [-1, 0.1, -0.28] : [0.86, 0.13, 0.5]));
  const outward = cross(across, axis);
  const origin = scale(
    sub(right ? [-248, -134, 30] : [355, -150, 44], [66, -427.84208, -49]),
    1.2 / 850.41278,
  );
  return (p) => [across, axis, outward].map((b) => dot(sub(p, origin), b));
}
const grips = [grip(true), grip(false)];
function torso([x, y, z], i) {
  const spine = sm(0.56, 0.94, y);
  const base = [
    (x + 0.033) * (0.87 + 0.16 * spine) - 0.011 * spine,
    0.403 + (y - 0.565) * 1.17 + 0.08 * (z + 0.05) + 0.1 * sm(0.59, 0.892, y),
    (z + 0.147) * 0.87 + 0.081 * spine - 0.015,
  ];
  let back = join({ hips: 1 }, { spine: 1 }, sm(0.548, 0.737, y));
  back = join(back, { chest: 1 }, sm(0.668, 0.866, y));
  const a = Math.abs(x - 0.019);
  let skull = sm(0.133, 0.24, z + (y - 0.96) * 0.54) * sm(0.78, 0.856, y);
  const ear = sm(0.959, 1.021, y) * sm(-0.014, 0.078, z) * sm(0.073, 0.139, a);
  skull = Math.max(skull, ear);
  if (parts[i] === 'Strap') skull = 0;
  if (tags[i] === 'teeth') skull = 1;
  const face = bound(
    [
      (x - 0.0186) * (1.92 - 0.345 * sm(0.065, 0.259, a)),
      1.501 + 1.67 * (y - 0.996),
      0.372 + (z - 0.324) * 1.6,
    ],
    { head: 1 },
  );
  return blend({ q: base, w: back }, face, skull);
}
function arm(p, s, side) {
  const [x, y, z] = p,
    right = s < 0;
  const t = sm(0.93, 0.736, y),
    fore = ramp(0.718, 0.53, y);
  const center = right
    ? [-0.35 - 0.101 * fore, 0.71, 0.023 + 0.08 * fore]
    : [0.348 + 0.087 * fore, 0.71, -0.062 + 0.131 * fore];
  const at = right
    ? [-0.281 - 0.095 * fore, 0.72, 0.155 + 0.048 * fore]
    : [0.313 + 0.086 * fore, 0.72, 0.13 + 0.045 * fore];
  const elbow = sm(0.823, 0.6, y - 0.33 * (Math.abs(x) - 0.35));
  const wrist = sm(0.607, 0.47, y);
  const upper = join(
    { chest: 1 },
    { ['upperarm' + side]: 1 },
    sm(0.98, 0.81, y - 0.4 * (Math.abs(x) - 0.249)),
  );
  let w = join(upper, { ['lowerarm' + side]: 1 }, elbow);
  w = join(w, { ['wrist' + side]: 1 }, wrist);
  let q = [
    at[0] + (x - center[0]) * 1.038,
    0.731 + (y - 0.716) * 1.087,
    at[2] + (z - center[2]) * 1.03,
  ];
  q = mix(
    [x * 1.049 + 0.016, 0.955 + (y - 0.91) * 0.977, 0.161 + (z + (right ? -0.024 : 0.05)) * 0.96],
    q,
    t,
  );
  const local = grips[right ? 0 : 1](p);
  const socket = 'handslot' + side;
  const held = scale(
    project(world[socket], scale(local, (right ? 0.847 : 0.841) / (0.585 * 1.05))),
    0.585,
  );
  return blend(
    { q, w },
    { q: held, w: { ['hand' + side]: 1 } },
    sm(0.609, 0.477, y - 0.21 * (z - 0.085)),
  );
}
function leg([x, y, z], s, side) {
  const right = s < 0,
    ankle = right ? [-0.376, 0.14, -0.024] : [0.236, 0.14, -0.233];
  const theta = right ? -0.092 : 0.438,
    co = Math.cos(theta),
    si = Math.sin(theta);
  const ax = (x - ankle[0]) * co - (z - ankle[2]) * si,
    az = (x - ankle[0]) * si + (z - ankle[2]) * co;

  const bottom = right
    ? 0.015 + 0.017 * sm(-0.055, 0.046, z) + 0.009 * sm(0.16, 0.29, z)
    : 0.015 * sm(-0.284, -0.162, z);
  const h = Math.max(0, y - bottom);
  const fy = 0.0141 + 0.012 * sm(-0.021, -0.078, az) + 0.92 * h * sm(0.0, 0.032, h);
  const foot = [s * 0.171 + ax * 0.997, fy, -0.009 + 0.744 * az];
  let w = join({ ['foot' + side]: 1 }, { ['toes' + side]: 1 }, ramp(0.065, 0.153, foot[2]));
  w = join(w, { ['lowerleg' + side]: 1 }, sm(0.114, 0.205, foot[1]));
  const calf = bound(foot, w);
  const shin = ramp(0.374, 0.138, y),
    hip = ramp(0.395, 0.604, y);
  const pivot = right
    ? [-0.267 - 0.11 * shin + 0.164 * hip, 0.376, 0.097 - 0.12 * shin - 0.118 * hip]
    : [0.243 - 0.009 * shin - 0.14 * hip, 0.376, -0.049 - 0.187 * shin - 0.104 * hip];
  const q = [
    s * (0.19 + 0.052 * shin - 0.09 * hip) + (x - pivot[0]) * 0.89,
    0.247 + (y - 0.38) * (y < 0.38 ? 0.676 : 1.04) + 0.095 * (z - pivot[2]),
    0.072 - (right ? 0.073 : 0.092) * shin - 0.061 * hip + (z - pivot[2]) * 0.831,
  ];
  let influence = join(
    { ['lowerleg' + side]: 1 },
    { ['upperleg' + side]: 1 },
    sm(0.289, 0.463, y + 0.1 * (z - pivot[2])),
  );
  influence = join(influence, { hips: 1 }, sm(0.47, 0.626, y));
  return blend({ q, w: influence }, calf, sm(0.254, 0.138, y));
}
let raw = vert.map((p, i) => {
  const [x, y, z] = p,
    s = x > 0 ? 1 : -1,
    side = s > 0 ? '.l' : '.r',
    a = Math.abs(x);
  const body = torso(p, i);
  if (parts[i] === 'Strap' || tags[i] === 'teeth') return body;
  const aa =
    tags[i] === 'arm'
      ? 1
      : sm(0.147, 0.28, a) * sm(1.013, 0.88, y) * sm(0.18, 0.096, z) * sm(0.751, 0.843, y);
  if (aa > 0) return blend(body, arm(p, s, side), aa);
  if (y > 0.7) return body;
  const cloth = {
    q: [
      (x + 0.022) * 0.867,
      0.407 + (y - 0.572) * 0.61,
      (z + 0.142) * (z < -0.142 ? 0.427 : 0.831) - 0.006,
    ],
    w: { hips: 1 },
  };
  let thigh =
    tags[i] === 'leg'
      ? 1
      : sm(0.65, 0.397, y) * sm(0.091, 0.2, a) * sm(-0.292, -0.125, z - 0.135 * x);
  if (y < 0.465 && tags[i] !== 'leg') thigh *= sm(0.3, 0.46, y);
  return blend(blend(body, cloth, sm(0.7, 0.54, y)), leg(p, s, side), thigh);
});
// Smooth over welded surface neighbours only. Keep the two grips, face and soles rigid.
for (let pass = 0; pass < 6; pass++) {
  raw = raw.map((v, i) => {
    const [x, y, z] = vert[i],
      a = Math.abs(x);
    if (y > 1.015 && z > 0.078) return v;
    const k =
      tags[i] === 'arm'
        ? sm(0.5, 0.65, y)
        : tags[i] === 'leg'
          ? sm(0.142, 0.23, y)
          : sm(0.108, 0.242, a) * sm(1.055, 0.92, y);
    if (tags[i] === 'teeth' || (y > 0.815 && z > 0.206) || parts[i] === 'Strap' || !next[i].size)
      return v;
    const w = {};
    let delta = [0, 0, 0];
    for (const j of next[i]) {
      for (const [name, t] of Object.entries(raw[j].w)) w[name] = (w[name] || 0) + t;
      delta = add(delta, sub(raw[j].q, v.q));
    }
    const q = add(v.q, scale(delta, (0.135 * k) / next[i].size));
    return { q, w: join(v.w, normalize(w), 0.49 * k) };
  });
}
// Invert the weighted idle pose once per welded vertex to get bind positions.
export let fitted = raw.map(({ q, w }) => ({
  p: project(matrix(w).invert(), scale(q, 1 / 0.585)),
  w,
  q,
}));
// Relax the shoulder and elbow in the skeleton's bind pose as well as in idle.
// This distributes the twist as the upper arm rotates out of the guard.
for (let round = 0; round < 6; round++) {
  fitted = fitted.map((v, i) => {
    const [x, y, z] = vert[i];
    const influence =
      sm(0.108, 0.234, Math.abs(x)) * sm(1.026, 0.918, y) * sm(0.517, 0.7, y) * sm(0.18, 0.111, z);
    if (!influence || !next[i].size || parts[i] !== 'Body') return v;
    const neighbors = [...next[i]].map((k) => fitted[k]);
    const avg = neighbors.reduce((s, n) => add(s, n.p), [0, 0, 0]).map((x) => x / neighbors.length);
    const w = {};
    for (const n of neighbors)
      for (const [bone, value] of Object.entries(n.w))
        w[bone] = (w[bone] || 0) + value / neighbors.length;
    return { ...v, p: mix(v.p, avg, 0.353 * influence), w: join(v.w, w, 0.244 * influence) };
  });
}
