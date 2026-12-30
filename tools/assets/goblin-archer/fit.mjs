import * as pc from 'playcanvas';
import { readFileSync } from 'node:fs';
import { join as path } from 'node:path';
import { add, sub, dot, normalise as unit, scale, cross } from '../pieces/mesh.mjs';
export const dir = 'reports/goblin-archer/';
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

// Work in the sculpt's original landmark coordinates before fitting to the leaned idle.
const raw = ([x, y, z]) => [x * 700 - 10, y * 700 - 427, z * 700];
const centre = [263, 21, 98];
const vertical = unit([127, 613, 162]),
  lateral = unit(cross(vertical, [0.74, 0, 0.68])),
  forward = cross(lateral, vertical);
export function gear(p) {
  const d = sub(raw(p), centre),
    a = dot(d, vertical),
    b = dot(d, lateral),
    c = dot(d, forward);
  return scale([0.79863551 * a - 0.60181502 * b, -0.60181502 * a - 0.79863551 * b, -c], 0.00206);
}
function leg(p, left) {
  const [x, y, z] = p,
    side = left ? '.l' : '.r';
  const a = point('foot' + side),
    k = point('lowerleg' + side),
    h = point('upperleg' + side);
  const base = left ? [-9, -358, -210] : [-265, -358, 16],
    knee = left ? [63, -180, -51] : [-196, -166, 105],
    hip = left ? [-30, -73, -94] : [-172, -73, 12];
  const t = sat((y - base[1]) / (knee[1] - base[1])),
    u = sat((y - knee[1]) / (hip[1] - knee[1]));
  const pivot = mix(mix(base, knee, t), hip, u),
    dest = mix(mix(a, k, t), h, u);
  const sole = smooth(-280, -365, y),
    angle = sole * (left ? -0.45 : -0.19),
    c = Math.cos(angle),
    s = Math.sin(angle);
  const X = x - pivot[0],
    Z = z - pivot[2],
    d = Z * c - X * s;
  const q = [
    dest[0] + 0.00111 * (X * c + Z * s),
    y < base[1] ? 0.003 + 0.00113 * (y + 427) : dest[1],
    dest[2] + d * (0.0011 - 0.00034 * sole * smooth(0, 125, d)),
  ];
  const toe = sole * smooth(40, 128, d);
  q[1] += 0.009 * toe + 0.005 * sole * smooth(0, -32, d);
  let w = join({ ['foot' + side]: 1 }, { ['lowerleg' + side]: 1 }, smooth(-375, -309, y));
  w = join(w, { ['upperleg' + side]: 1 }, smooth(knee[1] - 65, knee[1] + 51, y));
  w = join(w, { hips: 1 }, smooth(-115, -34, y));
  w = join(w, { ['toes' + side]: 1 }, toe);
  return { p: q, w };
}
function arm(p, left) {
  const [x, y, z] = p,
    side = left ? '.l' : '.r';
  const shoulder = point('upperarm' + side),
    elbow = point('lowerarm' + side),
    wrist = point('wrist' + side),
    slot = point('handslot' + side);
  const top = left ? [54, 154, -35] : [-196, 158, 36],
    bend = left ? [127, 22, -118] : [-289, 84, 8],
    end = left ? [207, 25, 40] : [-328, -54, 74];
  const e = left
    ? smooth(-58, 61, (34 - y) * 0.92 + (z + 112) * 0.52 + (x - 127) * 0.35)
    : smooth(135, 36, y);
  const g = left ? smooth(190, 252, x * 0.67 + z * 0.55 + 39) : smooth(-43, -92, y);
  function segment(a, b, c, d) {
    const dir = unit(sub(b, a)),
      towards = unit(sub(d, c)),
      v = cross(dir, towards),
      delta = sub(p, a),
      len = dot(delta, dir),
      q = sub(delta, scale(dir, len));
    const swung = add(
      q,
      add(cross(v, q), scale(cross(v, cross(v, q)), 1 / (1 + dot(dir, towards)))),
    );
    return add(c, add(scale(swung, 0.00122), scale(sub(d, c), len / Math.hypot(...sub(b, a)))));
  }
  const up = segment(top, bend, shoulder, elbow),
    lower = segment(bend, end, elbow, wrist);
  let glove;
  if (left) {
    const d = sub(p, centre),
      a = dot(d, vertical),
      b = dot(d, lateral),
      c = dot(d, forward);
    glove = add(slot, scale([-0.12 * a + 0.99 * c, 0.99 * a + 0.12 * c, -b], 0.00116));
  } else {
    const [u, v, w] = sub(p, [-336, -112, 106]),
      curl = smooth(-110, -174, y);
    glove = add(
      slot,
      scale([u + 0.13 * v + 18 * curl, 0.85 * v + 22 * curl, w - 27 * curl], 0.00117),
    );
  }
  const q = mix(up, mix(lower, glove, g), e);
  let w = join({ ['upperarm' + side]: 1 }, { ['lowerarm' + side]: 1 }, e);
  w = join(w, { ['wrist' + side]: 1 }, 0.52 * (left ? smooth(-45, 40, z) : smooth(1, -62, y)));
  w = join(w, { ['hand' + side]: 1 }, g);
  return { p: q, w };
}
function fit(p, armSide, legSide, quiver) {
  const [x, y, z] = p;
  const lift = smooth(-95, 220, y),
    head = smooth(154, 245, y + Math.max(0, z - 74) * 0.34);
  const dx = x + 92 - 32 * lift,
    dz = z + 57;
  let q = [
    0.00119 * (dx - 0.205 * dz),
    0.413 + (y + 80) * 0.00127,
    0.00116 * (dz + 0.205 * dx) + 0.046 * lift,
  ];
  if (quiver) return { p: q, w: { chest: 1 } };
  let w = join(
    join({ hips: 1 }, { spine: 1 }, smooth(-94, -4, y)),
    { chest: 1 },
    smooth(-4, 121, y),
  );
  w = join(w, { head: 1 }, head);
  const left = x > -75;
  let limb = armSide ? 1 : 0;
  if (y >= 95 && y < 217)
    limb =
      smooth(left ? 5 : -165, left ? 104 : -245, x) *
      smooth(205, 110, y) *
      smooth(134, 58, z) *
      smooth(-179, -94, z);
  if (limb) {
    const a = arm(p, armSide ? armSide === 1 : left);
    q = mix(q, a.p, limb);
    w = join(w, a.w, limb);
  }
  if (y < -46 && !limb) {
    const side = legSide ? legSide === 1 : x > -99;
    const band = legSide ? 1 : smooth(28, 114, Math.abs(x + 97)) * smooth(-46, -143, y);
    const l = leg(p, side);
    q = mix(q, l.p, band);
    w = join(w, l.w, band);
    if (!legSide && y < -110) {
      const flap = smooth(-105, -250, y) * (1 - band);
      q[1] += 0.065 * flap;
      w = join(w, { 'upperleg.r': 0.5, 'upperleg.l': 0.5 }, 0.71 * flap);
    }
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
  const quiver = verticesOf('Archer_Quiver');

  for (let i = 0; i < indices.length; i++) {
    const a = local[indices[i]],
      b = local[indices[i % 3 === 2 ? i - 2 : i + 1]];
    if (Math.hypot(...sub(vertices[a], vertices[b])) > 0.139) continue;
    adj[a].add(b);
    adj[b].add(a);
  }

  const sculpt = vertices.map(raw);
  // Trace islands below the shoulders and below the skirt separately. The gaps
  // between the arms, belt, hanging strips and feet are narrow in the scan.
  function islands(accept, side) {
    const pool = new Set(
        sculpt.map((_, i) => i).filter((i) => !quiver.has(i) && accept(sculpt[i])),
      ),
      out = new Map();
    while (pool.size) {
      const island = new Set([pool.values().next().value]);
      for (const i of island) {
        pool.delete(i);
        for (const n of adj[i]) if (pool.has(n)) island.add(n);
      }
      const sign = side([...island].map((i) => sculpt[i]));
      if (sign) for (const i of island) out.set(i, sign);
    }
    return out;
  }
  const arms = islands(
    ([, y]) => y < 95 && y > -211,
    (v) =>
      v.some(([x, y]) => x < -291 && y > -195)
        ? -1
        : v.some(([x, y]) => x > 200 && y > -65)
          ? 1
          : 0,
  );
  const legs = islands(
    ([, y]) => y < -161,
    (v) =>
      v.some(([x, y]) => x < -195 && y < -366)
        ? -1
        : v.some(([x, y]) => x > -64 && y < -370)
          ? 1
          : 0,
  );
  let fitted = sculpt.map((p, i) => fit(p, arms.get(i), legs.get(i), quiver.has(i)));
  for (let j = 0; j < 5; j++) {
    fitted = fitted.map(({ p, w }, i) => {
      const [x, y, z] = sculpt[i];
      if (
        y < -333 ||
        y > 239 ||
        quiver.has(i) ||
        !adj[i].size ||
        (x > 235 && y < 95) ||
        (x < -290 && y < -77)
      )
        return { p, w };
      const others = Array.from(adj[i], (k) => fitted[k]),
        other = {};
      for (let b of others)
        for (let [n, v] of Object.entries(b.w)) other[n] = (other[n] ?? 0) + v / others.length;
      const dest = scale(others.map((o) => o.p).reduce(add, [0, 0, 0]), 1 / others.length);
      const joint = Math.max(
        smooth(-298, -192, y) * smooth(-22, -103, y),
        smooth(205, 120, y) *
          smooth(75, 151, Math.abs(x + 75)) *
          smooth(-110, 5, y) *
          smooth(132, 75, z),
      );
      return { p: mix(p, dest, 0.29 * joint), w: join(w, other, 0.43) };
    });
  }
  const result = fitted.map(({ p, w }) => ({ p: posed(p, w), w }));
  return local.map((i) => result[i]);
}
