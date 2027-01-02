// The shape of the spider: a lumpy abdomen and a carapace lofted along their lines, legs of three
// parts that lie along +x of their bones, fangs, palps, eyes and many bristles. Every vertex goes
// with one bone alone. y is up, metres.

import { BODY, LEGS, WAIST } from '../../../apps/game/src/render/spider/shape.ts';
import { add, cross, dot, normalise, random, scale, sub } from '../pieces/mesh.mjs';

/** The joints of the skin, in the order of BONES of shape.ts. */
export const JOINT = { body: 0, abdomen: 1, fangs: [2, 3], palps: [4, 5], leg: (i, part) => 6 + i * 3 + part };

/** Where each surface lies in the texture, as left, top, right and bottom, from 0 to 1. */
export const ATLAS = {
  abdomen: [0, 0, 0.5, 0.5],
  carapace: [0.5, 0, 1, 0.5],
  femur: [0, 0.5, 1, 0.625],
  tibia: [0, 0.625, 1, 0.75],
  tarsus: [0, 0.75, 1, 0.875],
  fang: [0, 0.875, 0.25, 1],
  bristle: [0.25, 0.875, 0.5, 1],
  jaw: [0.5, 0.875, 0.75, 1],
  under: [0.75, 0.875, 1, 1],
};

/** The abdomen along its line, from the waist back: how far, how high, how wide and how deep. */
export const ABDOMEN_LINE = [
  [0.03, 0.0, 0.035, 0.03],
  [-0.01, 0.005, 0.085, 0.07],
  [-0.07, 0.015, 0.155, 0.115],
  [-0.17, 0.03, 0.212, 0.148],
  [-0.28, 0.042, 0.225, 0.158],
  [-0.38, 0.048, 0.2, 0.145],
  [-0.46, 0.046, 0.142, 0.108],
  [-0.51, 0.04, 0.07, 0.056],
  [-0.53, 0.036, 0.012, 0.012],
];
/** The carapace, from its back to its face. */
const CARAPACE_LINE = [
  [-0.18, 0.0, 0.028, 0.02],
  [-0.15, 0.0, 0.095, 0.05],
  [-0.09, 0.005, 0.16, 0.072],
  [-0.01, 0.005, 0.168, 0.078],
  [0.06, 0.012, 0.14, 0.082],
  [0.12, 0.022, 0.108, 0.088],
  [0.17, 0.022, 0.092, 0.075],
  [0.21, 0.012, 0.055, 0.045],
  [0.225, 0.008, 0.012, 0.012],
];

export class Skinned {
  positions = [];
  normals = [];
  uvs = [];
  joints = [];
  indices = [];

  vertex(position, normal, uv, joint) {
    this.positions.push(position);
    this.normals.push(normal);
    this.uvs.push(uv);
    this.joints.push(joint);
    return this.positions.length - 1;
  }

  get triangles() {
    return this.indices.length / 3;
  }
}

const inRect = ([left, top, right, bottom], u, v) => [
  left + (right - left) * Math.min(0.996, Math.max(0.004, u)),
  top + (bottom - top) * Math.min(0.99, Math.max(0.01, v)),
];

/** A point on a curve through the rows of `line`, `t` from 0 to 1 along it. */
function along(line, t) {
  const at = t * (line.length - 1);
  const i = Math.min(line.length - 2, Math.floor(at));
  const f = at - i;
  const pick = (k) => line[Math.min(line.length - 1, Math.max(0, k))];
  const [a, b, c, d] = [pick(i - 1), pick(i), pick(i + 1), pick(i + 2)];
  return b.map((_, k) => {
    const v =
      0.5 *
      (2 * b[k] +
        (c[k] - a[k]) * f +
        (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f +
        (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f);
    // A width never dips below nothing.
    return k >= b.length - 2 ? Math.max(0.002, v) : v;
  });
}

/**
 * A skin drawn round a line. `ring(t)` gives the middle, the two ways across and their radii. `bump`
 * swells a point of it. Returns a function that gives a point of the skin and what is straight out
 * from it there.
 */
function loft(mesh, { joint, ring, rings, sides, rect, bump = () => 0, uv }) {
  const point = (t, angle) => {
    const { at, right, up, rx, ry } = ring(t);
    const out = add(scale(right, Math.sin(angle) * rx), scale(up, Math.cos(angle) * ry));
    const swell = 1 + bump(t, angle);
    return add(at, scale(out, swell));
  };
  const normalAt = (t, angle) => {
    const e = 1e-3;
    const du = sub(point(Math.min(1, t + e), angle), point(Math.max(0, t - e), angle));
    const dv = sub(point(t, angle + e), point(t, angle - e));
    const { at } = ring(t);
    let n = normalise(cross(du, dv));
    if (dot(n, sub(point(t, angle), at)) < 0) n = scale(n, -1);
    return n;
  };
  const grid = [];
  const places = Array.isArray(rings) ? rings : Array.from({ length: rings + 1 }, (_, r) => r / rings);
  for (const t of places) {
    const row = [];
    for (let s = 0; s <= sides; s++) {
      // From under the line round over its top and under again.
      const angle = (s / sides - 0.5) * 2 * Math.PI;
      const where = uv ? uv(t, s / sides) : inRect(rect, s / sides, t);
      row.push(mesh.vertex(point(t, angle), normalAt(t, angle), where, joint));
    }
    grid.push(row);
  }
  for (let r = 0; r + 1 < grid.length; r++) {
    for (let s = 0; s < sides; s++) {
      const [a, b, c, d] = [grid[r][s], grid[r][s + 1], grid[r + 1][s + 1], grid[r + 1][s]];
      for (const corners of [
        [a, b, c],
        [a, c, d],
      ]) {
        const [p, q, o] = corners.map((i) => mesh.positions[i]);
        const face = cross(sub(q, p), sub(o, p));
        const outward = corners.reduce((sum, i) => add(sum, mesh.normals[i]), [0, 0, 0]);
        if (dot(face, face) < 1e-14) continue;
        mesh.indices.push(...(dot(face, outward) >= 0 ? corners : [corners[0], corners[2], corners[1]]));
      }
    }
  }
  return (t, angle) => ({ at: point(t, angle), normal: normalAt(t, angle) });
}

/** A ring round a line that runs along z. */
const alongZ = (line, y = 0) => (t) => {
  const [z, rise, rx, ry] = along(line, t);
  return { at: [0, rise + y, z], right: [1, 0, 0], up: [0, 1, 0], rx, ry };
};

/** A ring round a line through points, each `[x, y, z, radius]`. */
function tube(points) {
  return (t) => {
    const here = along(points.map(([x, y, z, r]) => [x, y, z, r, r]), t);
    const near = along(points.map(([x, y, z, r]) => [x, y, z, r, r]), Math.min(1, t + 0.02));
    const back = along(points.map(([x, y, z, r]) => [x, y, z, r, r]), Math.max(0, t - 0.02));
    const ahead = normalise(sub(near.slice(0, 3), back.slice(0, 3)));
    const aside = Math.abs(ahead[1]) > 0.94 ? [0, 0, 1] : [0, 1, 0];
    const right = normalise(cross(aside, ahead));
    const up = cross(ahead, right);
    return { at: here.slice(0, 3), right, up, rx: here[3], ry: here[3] };
  };
}

/** A bristle: a thin spike of three faces, lit as the skin that it grows from. */
function bristle(mesh, joint, { at, normal }, way, length, width, shade) {
  const direction = normalise(way);
  const other = Math.abs(direction[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const a = normalise(cross(direction, other));
  const b = cross(direction, a);
  const base = [0, 1, 2].map((i) => {
    const angle = (i / 3) * 2 * Math.PI;
    const p = add(at, add(scale(a, Math.cos(angle) * width), scale(b, Math.sin(angle) * width)));
    return mesh.vertex(sub(p, scale(normal, 0.004)), normal, inRect(ATLAS.bristle, shade, 0.15), joint);
  });
  const tip = mesh.vertex(
    add(at, scale(direction, length)),
    normalise(add(normal, direction)),
    inRect(ATLAS.bristle, shade, 0.9),
    joint,
  );
  for (let i = 0; i < 3; i++) {
    const [p, q] = [base[i], base[(i + 1) % 3]];
    const face = cross(
      sub(mesh.positions[q], mesh.positions[p]),
      sub(mesh.positions[tip], mesh.positions[p]),
    );
    const out = sub(mesh.positions[p], at);
    mesh.indices.push(...(dot(face, out) >= 0 ? [p, q, tip] : [q, p, tip]));
  }
}

const TAU = 2 * Math.PI;

/** From this radius, in metres, a bead has four times the faces. */
const ROUND_FROM = 0.012;

/** A small round thing of twenty faces, or of eighty. */
function bead(mesh, joint, centre, radius) {
  const t = (1 + Math.sqrt(5)) / 2;
  const corners = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ].map(normalise);
  const put = (n) => mesh.vertex(add(centre, scale(n, radius)), n, [0.5, 0.5], joint);
  const first = corners.map(put);
  const faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4],
    [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8],
    [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  for (const face of faces) {
    const [a, b, c] = face.map((i) => first[i]);
    if (radius < ROUND_FROM) {
      mesh.indices.push(a, b, c);
      continue;
    }
    // A large one is cut finer, or it reads as a hexagon from close by.
    const between = (i, j) => put(normalise(add(corners[face[i]], corners[face[j]])));
    const [ab, bc, ca] = [between(0, 1), between(1, 2), between(2, 0)];
    mesh.indices.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
}

function abdomen(mesh, chance) {
  const lumps = (t, angle) =>
    0.045 * Math.sin(t * 17 + angle * 3) * Math.sin(angle * 5 - t * 7) +
    0.035 * Math.sin(t * 31 - angle * 8);
  const skin = loft(mesh, {
    joint: JOINT.abdomen,
    ring: alongZ(ABDOMEN_LINE),
    rings: 22,
    sides: 28,
    rect: ATLAS.abdomen,
    bump: lumps,
  });
  // Bristles lie back along it, longest at the sides and the rear, where they make its outline.
  for (let i = 0; i < 300; i++) {
    const t = 0.1 + 0.88 * Math.sqrt(chance());
    const angle = (chance() - 0.5) * 1.55 * Math.PI;
    const spot = skin(Math.min(0.98, t), angle);
    const edge = Math.abs(Math.sin(angle));
    const length = 0.02 + chance() * 0.03 + edge * 0.012 + (t > 0.8 ? 0.014 : 0);
    const way = add(spot.normal, [0, 0.1, -1.1 - chance() * 0.6]);
    bristle(mesh, JOINT.abdomen, spot, way, length, 0.0048, 0.1 + chance() * 0.5 + edge * 0.35);
  }
  // Two short spinnerets at the back.
  for (const side of [-1, 1]) {
    loft(mesh, {
      joint: JOINT.abdomen,
      ring: tube([
        [side * 0.018, 0.0, -0.5, 0.022],
        [side * 0.03, -0.012, -0.555, 0.014],
        [side * 0.036, -0.014, -0.59, 0.003],
      ]),
      rings: 3,
      sides: 5,
      rect: ATLAS.jaw,
    });
  }
}

function carapace(mesh, chance) {
  const skin = loft(mesh, {
    joint: JOINT.body,
    ring: alongZ(CARAPACE_LINE),
    rings: 18,
    sides: 20,
    rect: ATLAS.carapace,
    bump: (t, angle) => 0.03 * Math.sin(angle * 9) * Math.sin(Math.PI * t),
  });
  for (let i = 0; i < 80; i++) {
    const angle = (chance() - 0.5) * 1.5 * Math.PI;
    const spot = skin(0.08 + 0.8 * chance(), angle);
    const way = add(spot.normal, [0, 0.1, -0.35]);
    bristle(mesh, JOINT.body, spot, way, 0.014 + chance() * 0.022, 0.005, 0.3 + chance() * 0.5);
  }
  // The roots of the legs.
  for (const { hip, side } of LEGS) {
    loft(mesh, {
      joint: JOINT.body,
      ring: tube([
        [side * 0.05, hip.y + 0.005, hip.z * 0.6, 0.04],
        [side * (Math.abs(hip.x) - 0.02), hip.y, hip.z, 0.044],
        [hip.x + side * 0.012, hip.y, hip.z, 0.036],
      ]),
      rings: 3,
      sides: 6,
      rect: ATLAS.under,
    });
  }
  return skin;
}

/** Where the eyes sit, as `[t, angle, radius]` on the carapace, for the left ones. */
const EYES = [
  [0.88, 0.34, 0.014],
  [0.86, 0.98, 0.009],
  [0.79, 0.2, 0.0085],
  [0.77, 0.62, 0.007],
];

function eyes(mesh, skin) {
  for (const [t, angle, radius] of EYES) {
    for (const side of [-1, 1]) {
      const { at, normal } = skin(t, side * angle);
      bead(mesh, JOINT.body, add(at, scale(normal, radius * 0.45)), radius);
    }
  }
}

/** The jaws with their fangs, and the palps: mirrored, each from its own root. */
function mouth(mesh, chance) {
  for (const [index, side] of [1, -1].entries()) {
    const x = (v) => v * side;
    const jaw = loft(mesh, {
      joint: JOINT.fangs[index],
      ring: tube([
        [0, 0.01, -0.03, 0.035],
        [x(0.006), 0.004, 0.04, 0.052],
        [x(0.01), -0.035, 0.082, 0.042],
        [x(0.008), -0.085, 0.088, 0.025],
      ]),
      rings: 6,
      sides: 8,
      rect: ATLAS.jaw,
    });
    loft(mesh, {
      joint: JOINT.fangs[index],
      ring: tube([
        [x(0.008), -0.075, 0.09, 0.022],
        [x(0.006), -0.13, 0.112, 0.017],
        [x(-0.006), -0.172, 0.094, 0.01],
        [x(-0.022), -0.182, 0.056, 0.002],
      ]),
      rings: 6,
      sides: 6,
      uv: (t, round) => inRect(ATLAS.fang, t, round),
    });
    for (let i = 0; i < 22; i++) {
      const spot = jaw(0.15 + 0.6 * chance(), (chance() - 0.5) * 2.4);
      const way = add(spot.normal, [0, -0.2, 0.4]);
      bristle(mesh, JOINT.fangs[index], spot, way, 0.02 + chance() * 0.018, 0.005, 0.4 + chance() * 0.6);
    }
    const palp = loft(mesh, {
      joint: JOINT.palps[index],
      ring: tube([
        [x(-0.02), 0, -0.02, 0.028],
        [x(0.05), 0.045, 0.08, 0.027],
        [x(0.066), -0.02, 0.17, 0.021],
        [x(0.058), -0.11, 0.21, 0.014],
      ]),
      rings: 7,
      sides: 6,
      rect: ATLAS.tibia,
    });
    for (let i = 0; i < 20; i++) {
      const spot = palp(0.2 + 0.75 * chance(), chance() * TAU);
      bristle(mesh, JOINT.palps[index], spot, add(spot.normal, [0, 0, 0.5]), 0.02 + chance() * 0.02, 0.0045, 0.4 + chance() * 0.6);
    }
  }
}

/**
 * The radius of each part of a leg, as `[share of its length, metres]`: it closes to a knuckle at
 * each end, so that no joint shows a hole.
 */
const LEG_PARTS = [
  {
    name: 'femur',
    sides: 8,
    bow: 0.022,
    radii: [[0, 0.018], [0.05, 0.043], [0.34, 0.056], [0.65, 0.047], [0.88, 0.036], [0.96, 0.047], [1, 0.022]],
    bristles: 22,
    long: 0.034,
  },
  {
    name: 'tibia',
    sides: 7,
    bow: 0.012,
    radii: [[0, 0.022], [0.06, 0.043], [0.17, 0.033], [0.45, 0.038], [0.8, 0.027], [0.94, 0.033], [1, 0.016]],
    bristles: 23,
    long: 0.03,
  },
  {
    name: 'tarsus',
    sides: 6,
    bow: 0,
    radii: [[0, 0.016], [0.07, 0.03], [0.3, 0.023], [0.55, 0.021], [0.8, 0.017], [0.92, 0.012], [1, 0.002]],
    bristles: 12,
    long: 0.02,
  },
];

function legs(mesh, chance) {
  LEGS.forEach(({ lengths }, leg) => {
    LEG_PARTS.forEach(({ name, sides, bow, radii, bristles, long }, part) => {
      const length = lengths[part];
      const joint = JOINT.leg(leg, part);
      /** The radius at `t`, along straight lines between the places that name one. */
      const radius = (t) => {
        const next = Math.max(1, radii.findIndex(([at]) => at >= t));
        const [[a, from], [b, to]] = [radii[next - 1], radii[next]];
        return from + ((to - from) * (t - a)) / (b - a);
      };
      const ring = (t) => {
        const slope = (bow * Math.PI * Math.cos(Math.PI * t)) / length;
        const up = normalise([-slope, 1, 0]);
        const at = [t * length, bow * Math.sin(Math.PI * t), 0];
        const r = radius(t);
        return { at, right: [0, 0, 1], up, rx: r, ry: r };
      };
      const skin = loft(mesh, {
        joint,
        ring,
        rings: radii.map(([at]) => at),
        sides,
        bump: (t, angle) => 0.07 * Math.sin(t * 23 + angle * 2) * Math.sin(angle * 3),
        uv: (t, round) => inRect(ATLAS[name], t, round),
      });
      for (let i = 0; i < bristles; i++) {
        const t = 0.07 + 0.84 * ((i + chance()) / bristles);
        const angle = chance() * TAU;
        const spot = skin(t, angle);
        // They lie towards the end of the leg, and few stick down where the floor is.
        const way = add(spot.normal, [1.5, spot.normal[1] < 0 ? 0.5 : 0, 0]);
        const size = long * (0.6 + chance() * 0.9) * (part === 2 ? 1 - t * 0.5 : 1);
        bristle(mesh, joint, spot, way, size, part === 2 ? 0.0035 : 0.0046, 0.15 + chance() * 0.7);
      }
    });
  });
}

/** The whole spider: its hide and its eyes, each vertex in the frame of its bone. */
export function buildSpider() {
  const chance = random(7);
  const hide = new Skinned();
  const glass = new Skinned();
  abdomen(hide, chance);
  const head = carapace(hide, chance);
  mouth(hide, chance);
  legs(hide, chance);
  eyes(glass, head);
  return { hide, eyes: glass };
}

export { BODY, WAIST };
