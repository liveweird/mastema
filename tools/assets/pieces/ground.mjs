// What lies on or under the floor: flagstones, graves, rubble, bones and the stairs behind the gate.

import { limb, skull } from './bones.mjs';
import { cross, Mesh, normalise, place, random, sub } from './mesh.mjs';
import { block } from './masonry.mjs';
import { ellipsoid, stone, tube } from './shapes.mjs';

/** A 2 x 2 m square of the floor, a shade uneven inside its edges, which meet the next one. */
function flags(mesh, next) {
  const cells = 8;
  const heights = [];
  for (let j = 0; j <= cells; j++) {
    for (let i = 0; i <= cells; i++) {
      const edge = i === 0 || j === 0 || i === cells || j === cells;
      heights.push(edge ? 0 : -next() * 0.012);
    }
  }
  const row = cells + 1;
  const at = (i, j) => [(i * 2) / cells - 1, heights[j * row + i], (j * 2) / cells - 1];
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (let j = 0; j <= cells; j++) {
    for (let i = 0; i <= cells; i++) {
      positions.push(at(i, j));
      const dx = sub(at(Math.min(i + 1, cells), j), at(Math.max(i - 1, 0), j));
      const dz = sub(at(i, Math.min(j + 1, cells)), at(i, Math.max(j - 1, 0)));
      const edge = i === 0 || j === 0 || i === cells || j === cells;
      normals.push(edge ? [0, 1, 0] : normalise(cross(dz, dx)));
      uvs.push([(i * 2) / cells, (j * 2) / cells]);
      if (i < cells && j < cells) {
        const k = j * row + i;
        indices.push(k, k + row, k + row + 1, k, k + row + 1, k + 1);
      }
    }
  }
  mesh.add('flags', positions, normals, uvs, indices);
}

/** A loose lump of stone lying at any angle. */
function lump(mesh, next, [x, y, z], [w, h, d]) {
  const least = Math.min(w, h, d);
  block(mesh, [x - w / 2, y - h / 2, z - d / 2], [x + w / 2, y + h / 2, z + d / 2], next, {
    cells: [1, 1, 1],
    // Broken, not dressed: hard edges and corners knocked well in.
    bevel: least * 0.12,
    rough: least * 0.25,
    chip: least * 0.7,
    turn: { x: (next() - 0.5) * 44, y: next() * 360, z: (next() - 0.5) * 44 },
  });
}

/** Pebbles strewn over a square, none higher than a boot's sole. */
function pebbles(mesh, next, count) {
  for (let i = 0; i < count; i++) {
    const size = 0.04 + next() * next() * 0.11;
    const place = [(next() - 0.5) * 1.7, size * 0.18, (next() - 0.5) * 1.7];
    lump(mesh, next, place, [size, size * 0.45, size * (0.6 + next() * 0.6)]);
  }
}

/** A loose bone, lying on the floor. */
function bone(mesh, next, [x, z]) {
  const angle = next() * 2 * Math.PI;
  const half = 0.11 + next() * 0.1;
  const end = (side) => [x + side * half * Math.cos(angle), 0.022, z + side * half * Math.sin(angle)];
  tube(mesh, 'bone', [end(-1), [x, 0.022, z], end(1)], [0.021, 0.014, 0.021]);
  for (const side of [-1, 1]) ellipsoid(mesh, 'bone', end(side), [0.026, 0.02, 0.026], 6, 4);
}

const floor = (seed, strewn, bones) => (mesh) => {
  const next = random(seed);
  flags(mesh, next);
  pebbles(mesh, next, strewn);
  for (let i = 0; i < bones; i++) bone(mesh, next, [(next() - 0.5) * 1.2, (next() - 0.5) * 1.2]);
};

/**
 * Cinders and flakes of ash that a fire has thrown around itself, thinner the further out: an oval
 * `x` by `z` metres either way, with little where the fire itself lies. So many charred `sticks` have
 * rolled out of it. They break the straight edge of the shade under the fire. Drawn only.
 */
const cinders = (seed, count, [x, z], sticks = 0) => (mesh) => {
  const next = random(seed);
  for (let i = 0; i < sticks; i++) {
    const angle = ((i + next()) / sticks) * 2 * Math.PI;
    const way = angle + (next() - 0.5) * 1.9;
    const half = 0.1 + next() * 0.17;
    const [cx, cz] = [0.62 * x * Math.cos(angle), 0.78 * z * Math.sin(angle)];
    const end = (side) => [cx + side * half * Math.cos(way), 0.025, cz + side * half * Math.sin(way)];
    const thick = 0.016 + next() * 0.022;
    tube(mesh, 'coal', [end(-1), [cx, 0.03, cz], end(1)], [thick, thick * 1.1, thick * 0.5], 5);
  }
  for (let i = 0; i < count; i++) {
    const angle = next() * 2 * Math.PI;
    const out = 0.55 + 0.45 * next() * next();
    const size = 0.012 + next() * next() * 0.045 * (1.5 - out);
    ellipsoid(
      mesh,
      next() < 0.16 ? 'worn' : 'coal',
      [x * out * Math.cos(angle), size * 0.2, z * out * Math.sin(angle)],
      [size * (0.7 + next()), size * 0.45, size],
      5,
      3,
    );
  }
};

/**
 * Fallen stones in a heap, `high` metres in the middle. A body walks over what is lower than the
 * simulation's `STEP`, 0.3 m, so a low heap stays under it and a high one stops a body.
 */
const rubble = (seed, count, high) => (mesh) => {
  const next = random(seed);
  const low = high <= 0.3;
  // A few dressed stones that came down whole, leaning on the heap.
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * 2 * Math.PI + next();
    const x = 0.45 * Math.cos(angle);
    const y = low ? 0.08 : 0.14 + (high - 0.3) * 0.7 * next();
    const z = 0.4 * Math.sin(angle);
    const tilt = low ? 10 : 34;
    block(mesh, [x - 0.27, y - 0.09, z - 0.15], [x + 0.27, y + 0.09, z + 0.15], next, {
      cells: [2, 1, 1],
      chip: 0.06,
      turn: { x: (next() - 0.5) * tilt, y: next() * 360, z: (next() - 0.5) * tilt },
    });
  }
  // The heap: large in the middle, gravel towards the edge.
  for (let i = 0; i < count; i++) {
    const out = next() ** 1.2;
    const angle = next() * 2 * Math.PI;
    const size = 0.1 + next() * next() * 0.42 * (1.15 - out);
    const tall = size * (0.4 + next() * 0.4) * (low ? 0.6 : 1);
    const lift = (low ? tall * 0.2 : size * 0.25) + Math.max(0, high - 0.3) * (1 - out) * next();
    const middle = [0.8 * out * Math.cos(angle), lift, 0.72 * out * Math.sin(angle)];
    lump(mesh, next, middle, [size * (0.8 + next() * 0.9), tall, size]);
  }
};

/** Five steps that rise away from the gate, towards -z. Drawn only: nobody climbs yet. */
function steps(mesh) {
  const next = random(97);
  for (let i = 0; i < 5; i++) {
    const front = 0.75 - i * 0.3;
    const joint = -0.2 + next() * 0.4;
    for (const [left, right] of [
      [-0.8, joint - 0.006],
      [joint + 0.006, 0.8],
    ]) {
      block(mesh, [left, 0, front - 0.31], [right, 0.25 * (i + 1), front], next, {
        faces: ['+x', '-x', '+y', '+z', ...(i === 4 ? ['-z'] : [])],
        chip: 0.05,
      });
    }
  }
  stone(mesh, 'blocks', { min: [-0.78, 0, -0.7], max: [0.78, 0.02, 0.7], bevel: 0.002, cells: [1, 1, 1], uv: () => ({ u: 0.03, v: 0.43, su: 0.4, sv: 0.2 }) });
}

/** The stair behind the gate: how high and how deep its steps are, and how many it has. */
const DOWN = { rise: 0.24, run: 0.3, count: 11 };
const DOWN_END = -0.5 - DOWN.count * DOWN.run;

/** A wall beside the stair, on one side, from `near` to `far` along z and between two heights. */
function sideWall(mesh, next, side, [near, far], [low, high]) {
  const courses = Math.round((high - low) / 0.42);
  const height = (high - low) / courses;
  for (let course = 0; course < courses; course++) {
    const joint = near + (far - near) * (0.35 + next() * 0.3);
    for (const [a, b] of [
      [near, joint],
      [joint, far],
    ]) {
      const part = new Mesh();
      const y = low + course * height;
      block(part, [0, y + 0.004, -0.1], [a - b - 0.012, y + height - 0.004, 0], next, {
        faces: ['+x', '-x', '+y', '+z', '-z'],
        cells: [2, 1, 1],
      });
      place(mesh, part, { y: side < 0 ? 90 : -90 }, [side * 0.72, 0, side < 0 ? a : b + 0.012]);
    }
  }
}

/**
 * A landing in the thickness of the wall, and a stair from it down into the dark, towards -z,
 * between two walls. Drawn only: nobody climbs yet.
 */
function stairDown(mesh) {
  const next = random(103);
  const { rise, run, count } = DOWN;
  for (const [left, right] of [[-0.62, 0.05], [0.06, 0.62]]) {
    block(mesh, [left, -0.24, -0.52], [right, -0.004, 0.5], next, { faces: ['+y', '-z'], chip: 0.05 });
  }
  for (let i = 1; i <= count; i++) {
    const front = -0.5 - (i - 1) * run;
    const joint = -0.25 + next() * 0.5;
    for (const [left, right] of [
      [-0.72, joint - 0.006],
      [joint + 0.006, 0.72],
    ]) {
      block(mesh, [left, -(i + 1) * rise, front - run - 0.03], [right, -i * rise, front], next, {
        faces: ['+y', '-z'],
        chip: 0.06,
      });
    }
  }
  for (const side of [-1, 1]) {
    sideWall(mesh, next, side, [-0.5, DOWN_END], [-(count + 1) * rise, -0.3]);
  }
}

/**
 * The walls beside the head of that stair. They are solid, for a light behind them must reach the
 * room through the gate alone. They end where a camera would see them over the wall.
 */
function stairHead(mesh) {
  const next = random(107);
  for (const side of [-1, 1]) sideWall(mesh, next, side, [0.48, -1.55], [-0.3, 2.4]);
}

/**
 * A gravestone let into the floor, 1 m by 2.1 m, with a cross on it. A broken one has cracked across
 * and sunk at one end.
 */
const ledger = (seed, { broken = false, cross = true } = {}) => (mesh) => {
  const next = random(seed);
  const top = 0.035;
  const stoneOf = (z0, z1, turn) => {
    const part = new Mesh();
    // Built along x, as its texture lies, and turned to lie along z.
    const [from, to] = [-z1, -z0];
    block(part, [from, -0.1, -0.5], [to, top, 0.5], next, {
      faces: ['+x', '-x', '+y', '+z', '-z'],
      cells: [3, 1, 2],
      bevel: 0.03,
      material: 'dressed',
      even: true,
      chip: broken ? 0.09 : 0.04,
    });
    place(mesh, part, { y: 90, ...turn }, [0, 0, 0]);
  };
  const mark = (min, max, turn = {}) => {
    const part = new Mesh();
    block(part, min, max, next, { faces: ['+x', '-x', '+y', '+z', '-z'], bevel: 0.014, chip: 0.02, material: 'dressed' });
    place(mesh, part, turn, [0, 0, 0]);
  };
  if (broken) {
    stoneOf(-1.05, 0.12, { x: 0.8, z: 0.6 });
    stoneOf(0.17, 1.05, { x: -1.6, z: -1 });
    mark([-0.05, top - 0.02, -0.8], [0.05, top + 0.018, 0.08], { x: 0.8, z: 0.6 });
    mark([-0.05, top - 0.02, 0.24], [0.05, top + 0.018, 0.72], { x: -1.6, z: -1 });
    mark([-0.24, top - 0.02, -0.52], [0.24, top + 0.018, -0.41], { x: 0.8, z: 0.6 });
  } else {
    stoneOf(-1.05, 1.05);
    if (!cross) return;
    mark([-0.05, top - 0.02, -0.82], [0.05, top + 0.02, 0.76]);
    mark([-0.25, top - 0.02, -0.52], [0.25, top + 0.02, -0.41]);
  }
};

/** Skulls stacked in the recess of a niche. They look out of it, along +z. */
function skulls(mesh) {
  const next = random(211);
  const rows = [
    { count: 4, y: 0.125, z: 0 },
    { count: 3, y: 0.265, z: -0.03 },
    { count: 2, y: 0.4, z: -0.05 },
  ];
  for (const { count, y, z } of rows) {
    for (let i = 0; i < count; i++) {
      const part = new Mesh();
      skull(part, [0, 0, 0]);
      const at = [(i - (count - 1) / 2) * 0.2 + (next() - 0.5) * 0.03, y, z + (next() - 0.5) * 0.05];
      // Lying on its back it looks up: tipped, it looks at whoever comes.
      place(mesh, part, { x: 80 + next() * 14, y: (next() - 0.5) * 50 }, at);
    }
  }
}

/** A heap of bones swept together, with a few skulls on it. Lower than a step. */
function bones(mesh) {
  const next = random(223);
  for (let i = 0; i < 44; i++) {
    const out = next() * 0.52;
    const angle = next() * 2 * Math.PI;
    const way = next() * Math.PI;
    const half = 0.07 + next() * 0.13;
    const [x, z] = [out * Math.cos(angle), out * 0.75 * Math.sin(angle)];
    const y = 0.015 + (0.52 - out) * 0.16 * next();
    const tilt = (next() - 0.5) * 0.03;
    const end = (side) => [
      x + side * half * Math.cos(way),
      Math.max(0.015, y + side * tilt),
      z + side * half * Math.sin(way),
    ];
    limb(mesh, end(-1), end(1), 0.008 + next() * 0.007);
  }
  for (const [x, y, z, turn] of [
    [-0.16, 0.11, 0.08, 40],
    [0.14, 0.12, 0.12, -30],
    [0.02, 0.14, -0.14, 100],
    [-0.42, 0.1, -0.16, 200],
    [0.5, 0.1, 0.2, -80],
  ]) {
    const part = new Mesh();
    skull(part, [0, 0, 0]);
    place(mesh, part, { x: 35 + next() * 40, y: turn }, [x, y, z]);
  }
}

export const GROUND = [
  { id: 'floor-slab-a', build: floor(81, 3, 0) },
  { id: 'floor-slab-b', build: floor(83, 26, 0) },
  { id: 'floor-slab-c', build: floor(85, 9, 3) },
  { id: 'rubble-a', build: rubble(91, 34, 0.26) },
  { id: 'rubble-b', build: rubble(93, 38, 0.8) },
  { id: 'steps', build: steps },
  { id: 'stair-down', build: stairDown },
  { id: 'stair-head', build: stairHead },
  { id: 'ledger-a', build: ledger(227) },
  { id: 'ledger-b', build: ledger(229, { broken: true }) },
  { id: 'ledger-c', build: ledger(233, { cross: false }) },
  { id: 'skulls', build: skulls },
  { id: 'cinders-a', build: cinders(211, 90, [0.62, 0.62]) },
  { id: 'cinders-b', build: cinders(223, 170, [0.95, 1.6], 22) },
  { id: 'bones', build: bones },
];
