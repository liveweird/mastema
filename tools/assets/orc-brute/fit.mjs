import * as pc from 'playcanvas';
import { readFileSync } from 'node:fs';
import { join as path } from 'node:path';
import { add, sub, dot, normalise as unit, scale, cross } from '../pieces/mesh.mjs';
export const dir = 'reports/orc-brute/';
export const measurements = process.env.REFIT ? dir : import.meta.dirname;
const { Idle: idle } = JSON.parse(readFileSync(path(measurements, 'reference.json')));
const sat = (v) => Math.max(0, Math.min(1, v)),
  smooth = (a, b, x) => {
    let t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
const mix = (a, b, t) => a.map((v, k) => v * (1 - t) + b[k] * t);
const transform = (M, p) => M.transformPoint(new pc.Vec3(...p)).toArray();
// Bind directly in the fitted guard. Inverting a blend of the stock rest
// rotations is ill-conditioned where the arms cross the torso.
export function bindGuard(skin) {
  const matrices = skin.getInverseBindMatrices();
  for (const [i, joint] of skin.listJoints().entries()) {
    const bind = new pc.Mat4().set(idle[joint.getName()].world).invert();
    matrices.setElement(i, Array.from(bind.data));
  }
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

// Work in the dimensions of the review sculpt, with one common transform for
// each grip, the attached weapon and the knuckles closed over it.
const scaleBack = 808.6456298828125 / 2.1;
const raw = ([x, y, z]) => [scaleBack * x - 74, scaleBack * y - 407, scaleBack * z];
const origin = [-250, -124, 205],
  span = [386, 161, -79],
  shaft = unit(span);
const edge = unit(cross(shaft, cross([0, 1, 0], shaft))),
  normal = cross(edge, shaft);
const world = new pc.Mat4().set(idle['hand.r'].world);
function grip(p) {
  const d = sub(p, origin);
  return [
    dot(edge, d) * 0.00145,
    (dot(shaft, d) * 0.48) / Math.hypot(...span),
    dot(normal, d) * 0.00139,
  ];
}
export function gear(p) {
  return grip(raw(p));
}
function leg(p, left) {
  const [x, y, z] = p,
    side = left ? '.l' : '.r';
  const base = left ? [119, -327, 0] : [-293, -333, 39],
    knee = left ? [90, -150, 33] : [-253, -176, 71],
    hip = left ? [9, -62, -43] : [-162, -68, -35];
  const a = point('foot' + side),
    k = point('lowerleg' + side),
    h = point('upperleg' + side);
  const t = sat((y - base[1]) / (knee[1] - base[1])),
    u = sat((y - knee[1]) / (hip[1] - knee[1]));
  const pivot = mix(mix(base, knee, t), hip, u),
    dest = mix(mix(a, k, t), h, u);
  const sole = smooth(-268, -341, y),
    angle = sole * (left ? -0.36 : 0.18);
  const c = Math.cos(angle),
    s = Math.sin(angle),
    X = x - pivot[0],
    Z = z - pivot[2],
    d = Z * c - X * s;
  const toe = sole * smooth(22, 110, d);
  const q = [
    dest[0] + (X * c + Z * s) * 0.00168,
    (y < base[1] ? 0.004 + ((y + 407) * (a[1] - 0.004)) / (base[1] + 407) : dest[1]) +
      0.008 * toe +
      0.003 * sole * smooth(-10, -51, d),
    dest[2] + d * (0.00174 - 0.00031 * toe),
  ];
  let w = join({ ['foot' + side]: 1 }, { ['lowerleg' + side]: 1 }, smooth(-354, -288, y));
  w = join(w, { ['upperleg' + side]: 1 }, smooth(-216, -110, y));
  w = join(w, { hips: 1 }, smooth(-106, -40, y));
  return { p: q, w: join(w, { ['toes' + side]: 1 }, toe) };
}
function arm(p, left) {
  const [x, y, z] = p,
    side = left ? '.l' : '.r';
  const shoulder = point('upperarm' + side),
    elbow = point('lowerarm' + side),
    wrist = point('hand' + side);
  const top = left ? [78, 195, -48] : [-235, 201, 60],
    bend = left ? [169, 73, -67] : [-277, 70, 65],
    end = left ? add(origin, span) : origin;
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
    return add(c, add(scale(swung, 0.00229), scale(sub(d, c), len / Math.hypot(...sub(b, a)))));
  }
  const up = segment(top, bend, shoulder, elbow),
    fore = segment(bend, end, elbow, wrist);
  const e = left ? smooth(129, 28, y - 0.65 * (z + 65)) : smooth(138, 15, y - 0.32 * (z - 60));
  const g = left ? smooth(10, 78, z - 0.22 * (x - 140)) : smooth(-12, -79, y - 0.24 * (z - 159));
  const glove = transform(world, grip(p));
  const q = mix(up, mix(fore, glove, g), e);
  let w = join({ ['upperarm' + side]: 1 }, { ['lowerarm' + side]: 1 }, e);
  w = join(w, { ['wrist' + side]: 1 }, 0.56 * smooth(0.04, 0.51, g));
  w = join(w, { ['hand' + side]: 1 }, g);
  return { p: q, w };
}
function fit(p, armSide, legSide, part) {
  const [x, y, z] = p,
    left = x > -81,
    ax = Math.abs(x + 81);
  const lift = smooth(-30, 240, y),
    dx = x + 81 - 18 * lift,
    dz = z + 53;
  let q = [
    dx * 0.00218 + 0.00014 * dz,
    0.803 + y * 0.00229,
    dz * 0.00215 - 0.00018 * dx + 0.14 * lift,
  ];
  let w = join(
    join({ hips: 1 }, { spine: 1 }, smooth(-66, 22, y)),
    { chest: 1 },
    smooth(15, 130, y),
  );
  const head =
    part === 'Eyes' || (part === 'Tusks' && x > -175)
      ? 1
      : smooth(110, 174, y) * smooth(122, 66, Math.abs(x + 60)) * smooth(13, 102, z);
  if (head) w = join(w, { head: 1 }, head);
  let limb = armSide ? 1 : 0;
  if (y >= 63) {
    limb = smooth(101, 188, ax) * smooth(293, 155, y);
    if (left && z > 52) limb = Math.max(limb, smooth(50, 84, x) * smooth(144, 80, y));
    if (!left) limb = Math.max(limb, smooth(-182, -231, x) * smooth(157, 80, y));
  }
  if (limb) {
    const a = arm(p, armSide ? armSide === 1 : left);
    q = mix(q, a.p, limb);
    w = join(w, a.w, limb * (1 - 0.32 * smooth(146, 245, y)));
  }
  if (y < -30 && !limb) {
    const l = leg(p, legSide ? legSide === 1 : left);
    const band = legSide ? 1 : smooth(46, 145, ax) * smooth(-30, -143, y) * smooth(-230, -174, y);
    q = mix(q, l.p, band);
    w = join(w, l.w, band);
    if (!legSide && y < -76) {
      const flap = smooth(-82, -314, y) * (1 - band);
      q[1] += 0.285 * flap;
      w = join(w, { 'upperleg.r': 0.5, 'upperleg.l': 0.5 }, 0.38 * flap);
    }
  }
  return { p: q, w };
}
export function fitSurface(positions, indices, parts) {
  const ids = new Map(),
    vertices = [],
    adj = [],
    partsOf = [];
  const local = positions.map((p, i) => {
    const k = p.join(',');
    if (!ids.has(k)) {
      ids.set(k, vertices.length);
      vertices.push(raw(p));
      adj.push(new Set());
      partsOf.push(parts.find((part) => part.end > i).name);
    }
    return ids.get(k);
  });
  for (let i = 0; i < indices.length; i++) {
    const a = local[indices[i]],
      b = local[indices[i % 3 === 2 ? i - 2 : i + 1]];
    adj[a].add(b);
    adj[b].add(a);
  }
  // Connectivity separates the skirt from the greaves, and the hands from
  // nearby straps. Joint weights are smoothed over the welded mesh.
  function islands(accept, side) {
    const pool = new Set(
        vertices.map((_, i) => i).filter((i) => partsOf[i] === 'Body' && accept(vertices[i])),
      ),
      out = new Map();
    while (pool.size) {
      const group = new Set([pool.values().next().value]);
      for (let i of group) {
        pool.delete(i);
        for (let n of adj[i]) if (pool.has(n)) group.add(n);
      }
      const v = [...group].map((i) => vertices[i]),
        s = side(v);
      if (s) for (let i of group) out.set(i, s);
    }
    return out;
  }
  const arms = islands(
    ([, y]) => y < 63 && y > -205,
    (v) => (v.some(([x]) => x < -345) ? -1 : v.some(([x, , z]) => x > 90 && z > 165) ? 1 : 0),
  );
  const legs = islands(
    ([, y]) => y < -211,
    (v) =>
      v.some(([x, y]) => x < 0 && y < -390) ? -1 : v.some(([x, y]) => x > 0 && y < -390) ? 1 : 0,
  );
  let fitted = vertices.map((p, i) => fit(p, arms.get(i), legs.get(i), partsOf[i]));
  for (let pass = 0; pass < 5; pass++)
    fitted = fitted.map(({ p, w }, i) => {
      const [x, y] = vertices[i];
      if (
        partsOf[i] !== 'Body' ||
        y < -333 ||
        y > 274 ||
        w.head > 0.95 ||
        !adj[i].size ||
        w['hand.r'] > 0.97 ||
        w['hand.l'] > 0.97
      )
        return { p, w };
      const neighbours = [...adj[i]].map((k) => fitted[k]),
        weights = {};
      for (let b of neighbours)
        for (let [n, v] of Object.entries(b.w))
          weights[n] = (weights[n] ?? 0) + v / neighbours.length;
      const dest = scale(neighbours.map((o) => o.p).reduce(add, [0, 0, 0]), 1 / neighbours.length);
      const blend = Math.max(
        smooth(-327, -207, y) * smooth(-20, -123, y),
        smooth(281, 173, y) * smooth(83, 165, Math.abs(x + 81)) * smooth(-97, 46, y),
      );
      return { p: mix(p, dest, 0.29 * blend), w: join(w, weights, 0.39) };
    });
  return local.map((i) => fitted[i]);
}
