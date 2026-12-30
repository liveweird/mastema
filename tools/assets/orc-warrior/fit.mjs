import * as pc from 'playcanvas';
import { readFileSync } from 'node:fs';
import { join as path } from 'node:path';
import { add, sub, dot, normalise as unit, scale, cross } from '../pieces/mesh.mjs';
export const dir = 'reports/orc-warrior/';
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

// Work in the dimensions of the review sculpt, with one common transform for
// each grip, the attached weapon and the knuckles closed over it.
const raw = ([x, y, z]) => [443 * x, 443 * y - 428, 443 * z];
const gearFrames = ['1H_Axe', 'Barbarian_Round_Shield'].map((name, left) => {
  const origin = left ? [212, -2, 4] : [-262, -71, 110];
  const normal = unit([0.78, 0.12, 1]),
    hilt = unit([-122, -49, 147]);
  const along = left ? unit(cross(normal, [1, 0, -0.78])) : hilt;
  const up = left ? along : unit(cross(along, cross([0, 1, 0], along)));
  const out = left ? normal : cross(up, along);
  const ahead = cross(out, up);
  const world = new pc.Mat4().set(idle[name].world);
  world.data.set(point(left ? 'handslot.l' : 'handslot.r'), 12);
  function local(p) {
    let d = sub(p, origin);
    return scale([dot(d, up), dot(d, ahead), dot(d, out)], left ? 0.00147 : 0.00181);
  }
  return { local, glove: (p) => transform(world, local(p)) };
});
export function gear(p, left) {
  return gearFrames[+left].local(raw(p));
}
function leg(p, left) {
  const [x, y, z] = p,
    side = left ? '.l' : '.r';
  const base = left ? [184, -362, -147] : [-191, -362, 129],
    knee = left ? [186, -188, -56] : [-160, -185, 103],
    hip = left ? [95, -67, -50] : [-73, -67, 13];
  const a = point('foot' + side),
    k = point('lowerleg' + side),
    h = point('upperleg' + side);
  const t = sat((y - base[1]) / (knee[1] - base[1])),
    u = sat((y - knee[1]) / (hip[1] - knee[1]));
  const pivot = mix(mix(base, knee, t), hip, u),
    dest = mix(mix(a, k, t), h, u);
  const sole = smooth(-304, -366, y),
    angle = sole * (left ? -0.2 : -0.13);
  const c = Math.cos(angle),
    s = Math.sin(angle),
    X = x - pivot[0],
    Z = z - pivot[2],
    d = Z * c - X * s;
  const toe = sole * smooth(22, 110, d);
  const q = [
    dest[0] + (X * c + Z * s) * 0.0019,
    (y < base[1] ? 0.002 + (y + 428) * 0.001982 : dest[1]) +
      0.008 * toe +
      0.003 * sole * smooth(-10, -51, d),
    dest[2] + d * (0.00196 - 0.00035 * toe),
  ];
  let w = join({ ['foot' + side]: 1 }, { ['lowerleg' + side]: 1 }, smooth(-375, -319, y));
  w = join(w, { ['upperleg' + side]: 1 }, smooth(-235, -124, y));
  w = join(w, { hips: 1 }, smooth(-106, -40, y));
  return { p: q, w: join(w, { ['toes' + side]: 1 }, toe) };
}
function arm(p, left) {
  const [x, y, z] = p,
    side = left ? '.l' : '.r';
  const shoulder = point('upperarm' + side),
    elbow = point('lowerarm' + side),
    wrist = point('wrist' + side);
  const top = left ? [165, 215, -65] : [-155, 215, -15],
    bend = left ? [258, 88, -112] : [-222, 78, -6],
    end = left ? [260, 21, -40] : [-254, -25, 67];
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
  const e = left ? smooth(148, 39, y - 0.32 * (z + 105)) : smooth(131, 36, y - 0.18 * z);
  const g = left
    ? smooth(-70, -9, z - 0.29 * (x - 240) - 0.25 * y)
    : smooth(0, -54, y - 0.25 * (z - 60));
  const glove = gearFrames[+left].glove(p);
  const q = mix(up, mix(fore, glove, g), e);
  let w = join({ ['upperarm' + side]: 1 }, { ['lowerarm' + side]: 1 }, e);
  w = join(w, { ['wrist' + side]: 1 }, 0.56 * smooth(0.04, 0.51, g));
  w = join(w, { ['hand' + side]: 1 }, g);
  return { p: q, w };
}
function fit(p, armSide, legSide, part) {
  const [x, y, z] = p,
    left = x > 9,
    ax = Math.abs(x - 10);
  const lift = smooth(-30, 240, y),
    dx = x - 10 - 19 * lift,
    dz = z + 52;
  let q = [
    dx * 0.00218 + 0.00018 * dz,
    0.936 + y * 0.00221,
    dz * 0.00211 - 0.00019 * dx + 0.079 * lift,
  ];
  let w = join(
    join({ hips: 1 }, { spine: 1 }, smooth(-61, 36, y)),
    { chest: 1 },
    smooth(22, 137, y),
  );
  const head =
    part === 'Eyes' || part === 'Tusks'
      ? 1
      : smooth(209, 270, y + Math.max(0, z - 47) * 0.42) *
        smooth(141, 86, Math.abs(x - 33)) *
        smooth(-126, -51, z);
  if (head) w = join(w, { head: 1 }, head);
  const mail =
    part === 'Mail' ||
    (y > 75 &&
      y < 235 &&
      ((x < -43 && x > -151 && (z < -76 || (z > 25 && z < 70))) ||
        (x > 21 && x < 155 && z < -145)));
  if (part === 'Mail') return { p: q, w: { chest: 1 } };
  let limb = armSide ? 1 : 0;
  if (y >= 101 && !mail) {
    limb = smooth(102, 195, ax) * smooth(320, 161, y);
    if (y < 173) limb = Math.max(limb, smooth(147, 204, ax) * smooth(175, 106, y));
  }
  if (limb) {
    const a = arm(p, armSide ? armSide === 1 : left);
    q = mix(q, a.p, limb);
    w = join(w, a.w, limb * (1 - 0.28 * smooth(146, 245, y)));
  }
  if (y < -24 && !limb) {
    const l = leg(p, legSide ? legSide === 1 : left);
    const band = legSide ? 1 : smooth(33, 130, ax) * smooth(-24, -141, y);
    q = mix(q, l.p, band);
    w = join(w, l.w, band);
    if (!legSide && y < -76) {
      const flap = smooth(-82, -260, y) * (1 - band);
      q[1] += 0.092 * flap;
      w = join(w, { 'upperleg.r': 0.5, 'upperleg.l': 0.5 }, 0.64 * flap);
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
    ([, y]) => y < 101 && y > -137,
    (v) => (v.some(([x]) => x < -260) ? -1 : v.some(([x]) => x > 280) ? 1 : 0),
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
        smooth(281, 173, y) * smooth(83, 165, Math.abs(x - 9)) * smooth(-97, 46, y),
      );
      return { p: mix(p, dest, 0.29 * blend), w: join(w, weights, 0.39) };
    });
  // Match each chain to the closest patch of backing. The same transform
  // on all its rings keeps the holes round when the chest turns.
  const linkIds = local.slice(parts.find((part) => part.name === 'Mail').start);
  const links = [...new Set(linkIds)];
  const perRing = 8 * 3;
  if (links.length !== 30 * perRing) throw Error('Unexpected fringe topology');
  let first = 0;
  for (const length of [3, 3, 2, 4, 5, 4, 2, 4, 3]) {
    const strand = links.slice(first, first + length * perRing);
    first += strand.length;
    const ring = strand.slice(0, perRing);
    const anchor = scale(ring.map((i) => vertices[i]).reduce(add, [0, 0, 0]), 1 / ring.length);
    const nearest = vertices
      .map((p, i) => ({ i, dist: Math.hypot(...sub(p, anchor)) }))
      .filter(({ i }) => partsOf[i] === 'Body')
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 3);
    const weights = {},
      delta = [0, 0, 0];
    const total = nearest.reduce((sum, o) => sum + 1 / o.dist, 0);
    for (const { i, dist } of nearest) {
      const frac = 1 / (total * dist),
        rest = fit(vertices[i], 0, 0, 'Mail').p;
      for (let d = 0; d < 3; d++) delta[d] += (fitted[i].p[d] - rest[d]) * frac;
      for (const [name, w] of Object.entries(fitted[i].w))
        weights[name] = (weights[name] ?? 0) + w * frac;
    }
    const w = combine(weights);
    for (const i of strand) fitted[i] = { p: add(fitted[i].p, delta), w };
  }
  const result = fitted.map(({ p, w }) => ({ p: posed(p, w), w, world: p }));
  return local.map((i) => result[i]);
}
