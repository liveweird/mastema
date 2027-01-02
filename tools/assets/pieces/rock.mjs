// The old mine's rock: hewn walls, the broken rock towards the camera, pillars left standing and
// what lies loose. A wall is one skin over a grid, pushed in and out by plates of noise, so that it
// breaks into facets. Its boxes in content/pieces/ are plain, and it stays within 5 cm of them.

import { flatUv, hashAt, lump, quad } from './facets.mjs';
import { add, normalise, random, scale } from './mesh.mjs';

/** The size of one plate of broken rock: wider than high, as rock splits along its beds. */
const PLATE = [0.62, 0.4, 0.55];
/** Below the floor, so that the box of a piece reaches into it. */
const FOOT = -0.08;

/** How far in one place has broken away, 0 to 1: the nearest plate's own depth and tilt. */
function plates(point, seed) {
  const cell = point.map((value, i) => Math.floor(value / PLATE[i]));
  let nearest = Infinity;
  let depth = 0;
  for (let n = 0; n < 27; n++) {
    const at = [cell[0] + (n % 3) - 1, cell[1] + (Math.floor(n / 3) % 3) - 1, cell[2] + Math.floor(n / 9) - 1];
    const own = (k) => hashAt(at, seed + k);
    const middle = at.map((c, i) => (c + own(i)) * PLATE[i]);
    const away = middle.map((value, i) => (point[i] - value) / PLATE[i]);
    const distance = away[0] ** 2 + away[1] ** 2 + away[2] ** 2;
    if (distance < nearest) {
      nearest = distance;
      depth = own(3) + away.reduce((sum, value, i) => sum + value * (own(4 + i) - 0.5) * 0.9, 0);
    }
  }
  return Math.min(1, Math.max(0, depth));
}

/** Evenly from `from` to `to` in steps of about `cell`, with each of `also` on the way. */
function cuts(from, to, cell, also = []) {
  const count = Math.max(1, Math.round((to - from) / cell));
  const even = Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
  const kept = even.filter((value) => also.every((edge) => Math.abs(edge - value) > cell * 0.45));
  return [...new Set([...kept, ...also, from, to])].sort((a, b) => a - b);
}

/** Of what rock a face is: a seam of ochre runs along the walls, and joins from piece to piece. */
function rockAt([x, y], top) {
  const seam = 1.18 + 0.2 * Math.sin(Math.PI * x) + 0.06 * Math.sin(3 * Math.PI * x);
  if (top) return 'rock-top';
  if (Math.abs(y - seam) < 0.1) return 'rock-ochre';
  // Damp towards the foot.
  return y < 0.4 + 0.15 * Math.sin(2 * Math.PI * x) ? 'rock-deep' : 'rock';
}

/**
 * A mass of rock over `x` and `z`, up to `height(x)`, with the faces of `faces` out of `front`
 * (+z), `back`, `left` (−x), `right` and `top`. `steps` are the places along x where its height
 * jumps. It stands out of that space by `out` at the most and breaks `relief` into it.
 */
export function rockMass(mesh, options) {
  const { x, z, height, seed, steps = [], relief = 0.13, out = 0.04, cell = 0.15 } = options;
  const faces = options.faces ?? ['front', 'back', 'left', 'right', 'top'];
  const xs = cuts(x[0], x[1], cell, steps.flatMap((step) => [step, step + 0.06]));
  const zs = cuts(z[0], z[1], cell * 1.5);
  const tallest = Math.max(...xs.map((value) => height(value)));
  const rows = Math.max(1, Math.round((tallest - FOOT) / (cell * 1.1)));
  const [m, q] = [xs.length - 1, zs.length - 1];
  const offset = [hashAt([seed, 0, 0], 1) * 2, hashAt([0, seed, 0], 2) * 2];

  const vertex = (i, j, k) => {
    const h = height(xs[i]);
    const at = [xs[i], FOOT + ((h - FOOT) * j) / rows, zs[k]];
    const inward = [
      (i === 0 ? 1 : 0) - (i === m ? 1 : 0),
      j === rows ? -1 : 0,
      (k === 0 ? 1 : 0) - (k === q ? 1 : 0),
    ];
    const onSide = inward[0] !== 0 && inward[2] === 0 && j < rows;
    // The sides break little: the next piece of a wall must meet them.
    const deep = onSide ? 0.04 : relief;
    const depth = -out + plates(at, seed) * (deep + out);
    const push = inward.some((value) => value !== 0) ? scale(normalise(inward), depth) : [0, 0, 0];
    // Off the grid, so that no line of it shows. Never past a border of the face.
    const loose = [
      i > 0 && i < m && steps.every((step) => Math.abs(xs[i] - step - 0.03) > 0.05),
      j > 0 && j < rows,
      k > 0 && k < q,
    ];
    const jitter = at.map((_, axis) => (loose[axis] ? (hashAt(at, seed + 11 + axis) - 0.5) * cell * 0.65 : 0));
    const point = add(add(at, push), jitter);
    // Nothing above the height of the box, or past its ends, by more than `out`.
    return [
      Math.min(x[1] + out, Math.max(x[0] - out, point[0])),
      Math.min(h + out, point[1]),
      Math.min(z[1] + out, Math.max(z[0] - out, point[2])),
    ];
  };

  const uv = (point, normal) => flatUv(point, normal, offset);
  const face = (corners, way) => {
    const middle = scale(corners.reduce(add), 1 / 4);
    const shaded = way[2] !== 0 ? options.faced : undefined;
    quad(mesh, shaded ?? rockAt(middle, way[1] === 1), corners, way, uv);
  };
  const sheet = (count, other, corner, way) => {
    for (let a = 0; a < count; a++) {
      for (let b = 0; b < other; b++) {
        face([corner(a, b), corner(a + 1, b), corner(a + 1, b + 1), corner(a, b + 1)], way);
      }
    }
  };
  if (faces.includes('front')) sheet(m, rows, (i, j) => vertex(i, j, q), [0, 0, 1]);
  if (faces.includes('back')) sheet(m, rows, (i, j) => vertex(i, j, 0), [0, 0, -1]);
  if (faces.includes('left')) sheet(q, rows, (k, j) => vertex(0, j, k), [-1, 0, 0]);
  if (faces.includes('right')) sheet(q, rows, (k, j) => vertex(m, j, k), [1, 0, 0]);
  if (faces.includes('top')) sheet(m, q, (i, k) => vertex(i, rows, k), [0, 1, 0]);
}

/** A height that jumps: `[from, to, height]` for each stretch of x, the highest that holds. */
const stepped = (base, raised) => (x) =>
  raised.reduce((high, [from, to, top]) => (x >= from && x <= to ? Math.max(high, top) : high), base);

/** A piece of wall 2 m long and 1 m thick, whose boxes are `base` high and the `raised` stretches. */
const wall = (seed, base, raised, faces) => (mesh) => {
  const steps = raised.flatMap(([from, to]) => [from - 0.06, to]).filter((x) => Math.abs(x) < 1);
  rockMass(mesh, {
    x: [-1.04, 1.04],
    z: [-0.5, 0.5],
    height: stepped(base, raised),
    seed,
    steps,
    faces,
    // A low wall's two faces are turned from the camera: all it ever sees of the one towards the
    // room are slivers edge-on, lit against black. So they are of the darkest stuff there is.
    faced: base < 2 ? 'earth-damp' : undefined,
  });
};

/** A full wall's back is never seen: those sides of a room are the ones away from the camera. */
const FULL = ['front', 'left', 'right', 'top'];

/** Fallen pieces at the foot of a face, along x from −1 to 1 and out to z. Drawn only. */
const scree = (seed, count, large) => (mesh) => {
  const next = random(seed);
  for (let i = 0; i < count; i++) {
    const size = 0.035 + next() ** 3 * large;
    // Most of it lies against the face.
    const out = 0.04 + next() ** 2 * 0.5;
    const at = [(next() - 0.5) * 2.1, size * 0.3, out];
    lump(mesh, next() < 0.3 ? 'rock-deep' : 'rock', at, [size, size * 0.65, size * 0.85], next);
  }
};

/** A heap of broken ore, 1.4 m across, with pieces that catch the light. */
function oreHeap(mesh) {
  const next = random(617);
  for (let i = 0; i < 60; i++) {
    const out = next() ** 0.8;
    const angle = next() * 2 * Math.PI;
    const size = 0.09 + next() ** 2 * 0.14;
    const high = 0.5 * (1 - out * out) * (0.4 + 0.6 * next());
    const at = [0.6 * out * Math.cos(angle), size * 0.4 + high, 0.52 * out * Math.sin(angle)];
    const material = next() < 0.1 ? 'ore' : next() < 0.15 ? 'rock' : 'rock-deep';
    lump(mesh, material, at, [size, size * 0.75, size * 0.9], next, { rough: 0.35 });
  }
}

/** A low mound of rock that fell from the roof, about 1.2 by 1 m. */
function boulder(mesh) {
  const next = random(641);
  lump(mesh, 'rock', [-0.13, 0.27, 0.02], [0.52, 0.46, 0.46], next, { yaw: 0.4, rough: 0.28 });
  lump(mesh, 'rock', [0.34, 0.18, -0.12], [0.33, 0.33, 0.33], next, { yaw: 2.1, rough: 0.3 });
  lump(mesh, 'rock-deep', [0.24, 0.12, 0.28], [0.28, 0.22, 0.24], next, { yaw: 4, rough: 0.35 });
  for (let i = 0; i < 12; i++) {
    const angle = next() * 2 * Math.PI;
    const size = 0.04 + next() * 0.07;
    const at = [0.58 * Math.cos(angle), size * 0.4, 0.46 * Math.sin(angle)];
    lump(mesh, 'rock-deep', at, [size, size * 0.6, size], next);
  }
}

/** A corner of the middle of a floor tile, 4 m across. */
const FLOOR = 2;

/** Smooth noise in the plane, 0 to 1. */
function ground([x, z], per, seed) {
  const [px, pz] = [x * per, z * per];
  const [ix, iz] = [Math.floor(px), Math.floor(pz)];
  const ease = (t) => t * t * (3 - 2 * t);
  const [fx, fz] = [ease(px - ix), ease(pz - iz)];
  const at = (dx, dz) => hashAt([ix + dx, 0, iz + dz], seed);
  return (
    (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fz) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fz
  );
}

/**
 * A 4 x 4 m tile of trodden earth with bare rock in it. Its edges meet those of any other tile that
 * is not turned. Inside, the texture is bent, so that it does not show where it repeats.
 */
const floor = (seed) => (mesh) => {
  const next = random(seed);
  const cells = 20;
  /** 0 on the border of the tile, 1 from half a metre inside it. */
  const within = (x, z) => Math.min(1, (FLOOR - Math.max(Math.abs(x), Math.abs(z))) / 0.5);
  const high = (x, z) =>
    (ground([x, z], 1.7, seed) * 0.022 + ground([x, z], 5, seed + 1) * 0.008) * within(x, z) - 0.004;
  const place = (i, j) => [(i / cells) * 2 * FLOOR - FLOOR, (j / cells) * 2 * FLOOR - FLOOR];
  const bent = ([x, z]) => {
    const bend = within(x, z) * 0.55;
    return [
      x + bend * (ground([x, z], 0.45, seed + 2) - 0.5),
      z + bend * (ground([x, z], 0.45, seed + 3) - 0.5),
    ];
  };
  // Damp hollows, darker than the rest.
  const sheets = { earth: [], 'earth-damp': [] };
  for (let i = 0; i < cells; i++) {
    for (let j = 0; j < cells; j++) {
      const [x, z] = place(i + 0.5, j + 0.5);
      const damp = ground([x, z], 0.8, seed + 4) * within(x, z) > 0.66;
      sheets[damp ? 'earth-damp' : 'earth'].push([i, j]);
    }
  }
  // Smooth, unlike the rock: its corners are shared.
  const normal = ([x, z]) => {
    const step = (2 * FLOOR) / cells;
    const slope = [high(x - step, z) - high(x + step, z), 2 * step, high(x, z - step) - high(x, z + step)];
    return Math.max(Math.abs(x), Math.abs(z)) > FLOOR - 0.01 ? [0, 1, 0] : normalise(slope);
  };
  for (const [material, squares] of Object.entries(sheets)) {
    if (squares.length === 0) continue;
    const places = new Map();
    const corner = (i, j) => {
      const key = i * (cells + 1) + j;
      if (!places.has(key)) places.set(key, { at: place(i, j), number: places.size });
      return places.get(key).number;
    };
    const indices = squares.flatMap(([i, j]) => [
      corner(i, j),
      corner(i, j + 1),
      corner(i + 1, j + 1),
      corner(i, j),
      corner(i + 1, j + 1),
      corner(i + 1, j),
    ]);
    const all = [...places.values()].map(({ at }) => at);
    mesh.add(
      material,
      all.map(([x, z]) => [x, high(x, z), z]),
      all.map(normal),
      all.map(bent),
      indices,
    );
  }
  // Bare rock that shows through: flat, and no higher than a sole.
  for (let i = 0; i < 4; i++) {
    const centre = [(next() - 0.5) * 3, -0.015, (next() - 0.5) * 3];
    const size = 0.18 + next() * 0.32;
    lump(mesh, 'rock-floor', centre, [size, 0.045, size * (0.5 + next() * 0.4)], next, { rough: 0.45 });
  }
  // Stones trodden in, and loose ones.
  for (let i = 0; i < 80; i++) {
    const size = 0.015 + next() ** 3 * 0.09;
    const centre = [(next() - 0.5) * 3.8, size * 0.2, (next() - 0.5) * 3.8];
    lump(mesh, next() < 0.5 ? 'rock-deep' : 'rock-floor', centre, [size, size * 0.6, size * 0.8], next);
  }
};

export const ROCK = [
  { id: 'rock-wall-a', build: wall(3011, 2.3, [[-1.04, 0.16, 2.65]], FULL) },
  { id: 'rock-wall-b', build: wall(3023, 2.42, [[-0.34, 0.74, 2.65]], FULL) },
  { id: 'rock-wall-c', build: wall(3037, 2.2, [[-0.62, 1.04, 2.48]], FULL) },
  // A pillar of rock that was left to hold the roof, and the corner where two walls meet.
  {
    id: 'rock-pillar',
    build: (mesh) => {
      rockMass(mesh, {
        x: [-0.5, 0.5],
        z: [-0.5, 0.5],
        height: stepped(2.4, [[-0.1, 0.5, 2.65]]),
        steps: [-0.16],
        seed: 3041,
        relief: 0.14,
      });
    },
  },
  { id: 'rock-low-a', build: wall(3049, 0.62, [[-1.04, -0.2, 1.05]]) },
  { id: 'rock-low-b', build: wall(3061, 0.5, [[0.1, 0.8, 0.82]]) },
  { id: 'rock-low-c', build: wall(3067, 0.78, [[-0.5, 0.3, 1.18]]) },
  { id: 'rock-scree-a', build: scree(3079, 44, 0.17) },
  { id: 'rock-scree-b', build: scree(3083, 30, 0.22) },
  { id: 'rock-boulder', build: boulder },
  { id: 'ore-heap', build: oreHeap },
  { id: 'mine-floor-a', build: floor(3089) },
  { id: 'mine-floor-b', build: floor(3109) },
  { id: 'mine-floor-c', build: floor(3119) },
];
