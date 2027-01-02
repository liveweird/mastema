// What people built in the old mine: timber that holds the roof, rails, carts and what they left.
// The rock itself is in rock.mjs. The boxes of a piece are content: content/pieces/.

import { facet, flatUv, lump, quad } from './facets.mjs';
import { add, cross, dot, Mesh, normalise, place, random, scale, sub } from './mesh.mjs';
import { tube } from './shapes.mjs';

/** How much of the texture a metre across and along a timber takes: drawn out, it reads as grain. */
const GRAIN = { across: 1.7, along: 0.13 };

/**
 * A rough-hewn squared log from `from` to `to`, `wide` by `high`: eight flat sides that wander a
 * little, with the grain along it and lighter end grain.
 */
function timber(mesh, from, to, [wide, high], next, { material = 'timber', rough = 0.012 } = {}) {
  const axis = sub(to, from);
  const length = Math.sqrt(dot(axis, axis));
  const along = normalise(axis);
  const side = normalise(cross(Math.abs(along[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1], along));
  const up = cross(along, side);
  const [w, h] = [wide / 2, high / 2];
  const chamfer = Math.min(w, h) * 0.3;
  const section = [
    [-w + chamfer, -h], [w - chamfer, -h], [w, -h + chamfer], [w, h - chamfer],
    [w - chamfer, h], [-w + chamfer, h], [-w, h - chamfer], [-w, -h + chamfer],
  ];
  const parts = Math.max(1, Math.round(length / 0.3));
  const rings = Array.from({ length: parts + 1 }, (_, i) => {
    const middle = add(from, scale(axis, i / parts));
    const swell = 1 - next() * 0.07;
    return section.map(([a, b]) => {
      const [da, db] = [(next() - 0.5) * rough, (next() - 0.5) * rough];
      return add(middle, add(scale(side, a * swell + da), scale(up, b * swell + db)));
    });
  });
  const offset = [next() * 2, next() * 2];
  let round = 0;
  section.forEach(([a0, b0], s) => {
    const t = (s + 1) % section.length;
    const [a1, b1] = section[t];
    const width = Math.hypot(a1 - a0, b1 - b0);
    const out = add(scale(side, (a0 + a1) / 2), scale(up, (b0 + b1) / 2));
    for (let i = 0; i < parts; i++) {
      const corners = [rings[i][s], rings[i][t], rings[i + 1][t], rings[i + 1][s]];
      const uvs = [
        [offset[0] + round * GRAIN.across, offset[1] + ((length * i) / parts) * GRAIN.along],
        [offset[0] + (round + width) * GRAIN.across, offset[1] + ((length * i) / parts) * GRAIN.along],
        [offset[0] + (round + width) * GRAIN.across, offset[1] + ((length * (i + 1)) / parts) * GRAIN.along],
        [offset[0] + round * GRAIN.across, offset[1] + ((length * (i + 1)) / parts) * GRAIN.along],
      ];
      const of = (point) => uvs[corners.indexOf(point)];
      quad(mesh, material, corners, out, of);
    }
    round += width;
  });
  for (const [ring, way] of [
    [rings[0], scale(along, -1)],
    [rings[parts], along],
  ]) {
    const middle = scale(ring.reduce(add), 1 / ring.length);
    ring.forEach((point, s) => {
      facet(mesh, 'timber-end', [middle, point, ring[(s + 1) % ring.length]], way, (p, normal) =>
        flatUv(p, normal, offset),
      );
    });
  }
}

/** The height of the underside of a beam, in metres, and how thick a post and a beam are. */
const BEAM = { low: 2.35, high: 0.28, wide: 0.32 };
const POST = 0.32;
const TOP = BEAM.low + BEAM.high;

/** A post from the floor to `to`, whose head stands a little off its foot. */
function post(mesh, [x, z], to, next, material = 'timber-old') {
  const lean = [(next() - 0.5) * 0.03, (next() - 0.5) * 0.03];
  timber(mesh, [x - lean[0], -0.05, z - lean[1]], [x + lean[0], to, z + lean[1]], [POST, POST], next, {
    material,
  });
}

/** An iron band round a post. */
function band(mesh, [x, y, z], half) {
  const corners = [
    [x - half, y, z - half],
    [x + half, y, z - half],
    [x + half, y, z + half],
    [x - half, y, z + half],
  ];
  corners.forEach((from, i) => {
    const to = corners[(i + 1) % 4];
    const out = sub(scale(add(from, to), 0.5), [x, y, z]);
    const raise = (p) => add(p, [0, 0.07, 0]);
    quad(mesh, 'rust', [from, to, raise(to), raise(from)], out, (p, n) => flatUv(p, n, [0, 0]));
  });
}

/** Two posts at ±`half` with a beam across them, and braces in the corners where there is room. */
const frame = (seed, half, braced) => (mesh) => {
  const next = random(seed);
  for (const end of [-1, 1]) {
    post(mesh, [end * half, 0], BEAM.low + 0.04, next);
    band(mesh, [end * half, 2.06, 0], POST / 2 + 0.008);
    // A wedge driven in between the post and the beam.
    timber(mesh, [end * half - 0.21, BEAM.low - 0.01, 0], [end * half + 0.21, BEAM.low - 0.01, 0], [0.29, 0.05], next);
    if (braced) {
      const foot = [end * (half - 0.13), 1.93, 0];
      const head = [end * (half - 0.42), BEAM.low + 0.02, 0];
      timber(mesh, foot, head, [0.12, 0.12], next);
    }
  }
  // The beam, in two sags: heavy timber that has carried the roof for long.
  const reach = half + 0.26;
  const middle = [0, BEAM.low + BEAM.high / 2 - 0.018, 0];
  const end = (s) => [s * reach, BEAM.low + BEAM.high / 2 + 0.004, 0];
  timber(mesh, end(-1), middle, [BEAM.wide, BEAM.high], next, { material: 'timber-old' });
  timber(mesh, middle, end(1), [BEAM.wide, BEAM.high], next, { material: 'timber-old' });
};

/** One post against a wall, with a short plank on its head. */
function prop(mesh) {
  const next = random(709);
  post(mesh, [0, 0], TOP - 0.16, next);
  band(mesh, [0, 0.32, 0], POST / 2 + 0.006);
  timber(mesh, [-0.26, TOP - 0.13, 0], [0.26, TOP - 0.13, 0], [0.28, 0.09], next);
}

/** Where the rails lie from the middle of the track, and how high they are. */
const RAIL = { at: 0.31, high: 0.095 };

/** A rail from `from` to `to` along z, at `x`: rusty but for its head, which wheels have worn. */
function rail(mesh, x, from, to, next) {
  const parts = 4;
  for (const [material, wide, low, high] of [
    ['rust', 0.075, 0.035, 0.052],
    ['rust', 0.028, 0.052, 0.078],
    ['rail', 0.052, 0.078, RAIL.high],
  ]) {
    for (let i = 0; i < parts; i++) {
      const z = (k) => from + ((to - from) * k) / parts;
      const corner = (s, t, k) => [x + (s * wide) / 2, t, z(k)];
      for (const [corners, out] of [
        [[corner(-1, high, i), corner(1, high, i), corner(1, high, i + 1), corner(-1, high, i + 1)], [0, 1, 0]],
        [[corner(1, low, i), corner(1, low, i + 1), corner(1, high, i + 1), corner(1, high, i)], [1, 0, 0]],
        [[corner(-1, low, i), corner(-1, low, i + 1), corner(-1, high, i + 1), corner(-1, high, i)], [-1, 0, 0]],
      ]) {
        quad(mesh, material, corners, out, (p, n) => flatUv(p, n, [next(), 0]));
      }
    }
    for (const [zAt, way] of [
      [from, -1],
      [to, 1],
    ]) {
      const end = [
        [x - wide / 2, low, zAt],
        [x + wide / 2, low, zAt],
        [x + wide / 2, high, zAt],
        [x - wide / 2, high, zAt],
      ];
      quad(mesh, material, end, [0, 0, way], (p, n) => flatUv(p, n, [0, 0]));
    }
  }
}

/** A sleeper across the track at `z`, sunk into the floor. */
function sleeper(mesh, z, next) {
  const half = 0.48 + next() * 0.08;
  const skew = (next() - 0.5) * 0.07;
  const shift = (next() - 0.5) * 0.08;
  timber(mesh, [shift - half, 0.012, z - skew], [shift + half, 0.012, z + skew], [0.17, 0.052], next, {
    material: 'timber-old',
    rough: 0.022,
  });
}

/** Two metres of track along z. */
function track(mesh) {
  const next = random(719);
  for (const z of [-0.75, -0.24, 0.26, 0.76]) sleeper(mesh, z, next);
  for (const side of [-1, 1]) rail(mesh, side * RAIL.at, -1, 1, next);
}

/** Where the track ends: a balk across it, and one sleeper that came loose. */
function trackEnd(mesh) {
  const next = random(727);
  for (const z of [-0.75, -0.24]) sleeper(mesh, z, next);
  for (const side of [-1, 1]) rail(mesh, side * RAIL.at, -1, side < 0 ? 0.12 : 0.02, next);
  timber(mesh, [-0.56, 0.09, 0.2], [0.54, 0.09, 0.14], [0.2, 0.18], next, { material: 'timber-old' });
  timber(mesh, [-0.1, 0.03, 0.42], [0.72, 0.03, 0.72], [0.17, 0.05], next, { rough: 0.022 });
}

/** A board with four corners on its outer face, `thick` towards the inside. */
function panel(mesh, material, outer, inward, thick, uv) {
  const inner = outer.map((point) => add(point, scale(inward, thick)));
  const middle = scale([...outer, ...inner].reduce(add), 1 / 8);
  const faces = [
    outer,
    inner,
    ...outer.map((point, i) => [point, outer[(i + 1) % 4], inner[(i + 1) % 4], inner[i]]),
  ];
  for (const face of faces) {
    quad(mesh, material, face, sub(scale(face.reduce(add), 1 / 4), middle), uv);
  }
}

/** The tub of a cart: half its width and length at the floor of it and at its rim. */
const TUB = {
  low: { x: 0.29, z: 0.43, y: 0.35 },
  high: { x: 0.44, z: 0.58, y: 0.92 },
};

/** A place on the tub: `s` and `t` are the signs of x and z, `up` from 0 (floor) to 1 (rim). */
function onTub(s, t, up) {
  const { low, high } = TUB;
  const mix = (a, b) => a + (b - a) * up;
  return [s * mix(low.x, high.x), mix(low.y, high.y), t * mix(low.z, high.z)];
}

/** A wooden tub of planks with iron at its corners and rim, on four wheels, with ore in it. */
function cartBody(mesh, next, load) {
  const planks = [
    [0, 0.31],
    [0.34, 0.65],
    [0.68, 1],
  ];
  const sides = [
    { corners: (a, b) => [onTub(1, 1, a), onTub(1, -1, a), onTub(1, -1, b), onTub(1, 1, b)], in: [-1, 0, 0] },
    { corners: (a, b) => [onTub(-1, -1, a), onTub(-1, 1, a), onTub(-1, 1, b), onTub(-1, -1, b)], in: [1, 0, 0] },
    { corners: (a, b) => [onTub(-1, 1, a), onTub(1, 1, a), onTub(1, 1, b), onTub(-1, 1, b)], in: [0, 0, -1] },
    { corners: (a, b) => [onTub(1, -1, a), onTub(-1, -1, a), onTub(-1, -1, b), onTub(1, -1, b)], in: [0, 0, 1] },
  ];
  for (const side of sides) {
    for (const [a, b] of planks) {
      const offset = [next() * 2, next() * 2];
      panel(mesh, 'timber', side.corners(a, b), side.in, 0.045, (point, normal) => {
        const [u, v] = flatUv(point, normal, [0, 0]);
        // The grain lies along the plank.
        return [offset[0] + v * GRAIN.across, offset[1] + u * GRAIN.along];
      });
    }
  }
  const floor = [onTub(-1, -1, 0), onTub(1, -1, 0), onTub(1, 1, 0), onTub(-1, 1, 0)];
  panel(mesh, 'timber-old', floor, [0, 1, 0], 0.05, (point, normal) => flatUv(point, normal, [0, 0]));
  const iron = (from, to, size) => {
    timber(mesh, from, to, size, next, { material: 'rust', rough: 0.003 });
  };
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) iron(onTub(s, t, -0.02), onTub(s, t, 1.02), [0.06, 0.06]);
    iron(onTub(s, -1, 1), onTub(s, 1, 1), [0.055, 0.045]);
    iron(onTub(-1, s, 1), onTub(1, s, 1), [0.055, 0.045]);
  }
  // The chassis under it, a solid deck that shows as one when the cart lies on its side.
  const deck = (x, z) => [x * 0.27, 0.185, z * 0.48];
  for (const end of [-1, 1]) {
    timber(mesh, deck(end * 0.5, -1), deck(end * 0.5, 1), [0.27, 0.13], next, { material: 'timber' });
  }
  // The frame, the axles and the flanged wheels.
  for (const s of [-1, 1]) {
    timber(mesh, [s * 0.2, 0.31, -0.52], [s * 0.2, 0.31, 0.52], [0.09, 0.09], next, { material: 'timber-old' });
    tube(mesh, 'iron', [[-0.4, 0.17, s * 0.3], [0, 0.17, s * 0.3], [0.4, 0.17, s * 0.3]], 0.03, 6);
    for (const side of [-1, 1]) {
      const at = (x) => [side * x, 0.17, s * 0.3];
      tube(mesh, 'rust', [at(0.34), at(0.37), at(0.4)], [0.17, 0.17, 0.155], 12);
      tube(mesh, 'iron', [at(0.33), at(0.345)], [0.19, 0.19], 12);
      tube(mesh, 'rail', [at(0.4), at(0.44)], [0.07, 0.05], 8);
    }
  }
  for (let i = 0; i < load; i++) {
    const size = 0.07 + next() * 0.09;
    const out = [(next() - 0.5) * 0.55, 0.7 + next() * 0.17, (next() - 0.5) * 0.82];
    const material = next() < 0.2 ? 'ore' : 'rock-deep';
    lump(mesh, material, out, [size, size * 0.75, size], next);
  }
}

function cart(mesh) {
  cartBody(mesh, random(733), 24);
}

/** One that ran off the track and lies on its side, what it carried spilled before it. */
function tippedCart(mesh) {
  const body = new Mesh();
  const next = random(739);
  cartBody(body, next, 0);
  // On its side: the rim of one side and a wheel rest on the floor.
  place(mesh, body, { z: -96 }, [-0.52, 0.6, 0]);
  for (let i = 0; i < 26; i++) {
    const size = 0.035 + next() ** 2 * 0.13;
    const out = next() ** 1.4;
    const at = [0.18 + out * 0.3, size * 0.4, (next() - 0.5) * 1.1 * (1 - out * 0.5)];
    const material = next() < 0.2 ? 'ore' : 'rock-deep';
    lump(mesh, material, at, [size, size * 0.7, size], next);
  }
}

/** Loose planks that were thrown down, across one another. Drawn only. */
function boards(mesh) {
  const next = random(743);
  const lies = [
    [0.0, 0.0, 8, 1.5],
    [0.12, 0.22, -17, 1.15],
    [-0.15, -0.2, 31, 0.95],
    [0.35, -0.05, 74, 0.8],
  ];
  lies.forEach(([x, z, turned, long], i) => {
    const [cos, sin] = [Math.cos((turned * Math.PI) / 180), Math.sin((turned * Math.PI) / 180)];
    const end = (s) => [x + s * (long / 2) * cos, 0.022 + i * 0.016, z + s * (long / 2) * sin];
    timber(mesh, end(-1), end(1), [0.17, 0.035], next, { rough: 0.018 });
  });
}

/** A pick and a shovel, leaning on what stands behind them, towards −z. Drawn only. */
function tools(mesh) {
  const next = random(751);
  // The pick: its haft, and a head that curves down to two points.
  timber(mesh, [-0.22, 0.02, 0.28], [-0.22, 0.82, -0.04], [0.042, 0.052], next);
  for (const side of [-1, 1]) {
    const path = [
      [-0.22, 0.79, -0.028],
      [-0.22 + side * 0.15, 0.775, -0.03],
      [-0.22 + side * 0.31, 0.69, -0.012],
    ];
    tube(mesh, 'iron', path, [0.04, 0.026, 0.006], 6);
  }
  // The shovel stands on its blade.
  timber(mesh, [0.2, 0.3, 0.14], [0.26, 1.02, -0.06], [0.04, 0.04], next);
  timber(mesh, [0.18, 1.02, -0.062], [0.34, 1.02, -0.058], [0.035, 0.035], next);
  const blade = [
    [0.08, 0.02, 0.25],
    [0.31, 0.02, 0.25],
    [0.28, 0.33, 0.13],
    [0.12, 0.33, 0.13],
  ];
  panel(mesh, 'rust', blade, [0, -0.3, -0.95], 0.018, (p, n) => flatUv(p, n, [0, 0]));
}

export const MINE = [
  { id: 'mine-frame', build: frame(761, 1.35, true) },
  { id: 'mine-frame-narrow', build: frame(769, 0.72, false) },
  { id: 'mine-prop', build: prop },
  { id: 'mine-rail', build: track },
  { id: 'mine-rail-end', build: trackEnd },
  { id: 'mine-cart', build: cart },
  { id: 'mine-cart-tipped', build: tippedCart },
  { id: 'mine-boards', build: boards },
  { id: 'mine-tools', build: tools },
];
