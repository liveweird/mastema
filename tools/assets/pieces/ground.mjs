// What lies on or under the floor: flagstones, rubble and the stair behind the gate.

import { cross, normalise, random, sub } from './mesh.mjs';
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
  return [];
};

/** The vertices of the top of a heap. */
const upper = (p) => p[1] > 0.3;

/**
 * The bounds of the vertices for which `wanted` holds, as a box whose underside is at `bottom`, or
 * lower where a stone has sunk further into the floor.
 */
function boundsOf(mesh, wanted, bottom) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const { positions } of mesh.parts.values()) {
    for (const p of positions.filter(wanted)) {
      for (let axis = 0; axis < 3; axis++) {
        min[axis] = Math.min(min[axis], p[axis]);
        max[axis] = Math.max(max[axis], p[axis]);
      }
    }
  }
  min[1] = wanted === upper ? bottom : Math.min(min[1], bottom);
  const up = (value) => Math.ceil(value * 1000) / 1000;
  const down = (value) => Math.floor(value * 1000) / 1000;
  return { min: min.map(down), max: max.map(up) };
}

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
  if (low) return [boundsOf(mesh, () => true, -0.05)];
  return [boundsOf(mesh, (p) => p[1] <= 0.3, -0.05), boundsOf(mesh, upper, 0.25)];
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
  return [];
}

export const GROUND = [
  { id: 'floor-slab-a', fades: false, build: floor(81, 3, 0) },
  { id: 'floor-slab-b', fades: false, build: floor(83, 26, 0) },
  { id: 'floor-slab-c', fades: false, build: floor(85, 9, 3) },
  { id: 'rubble-a', fades: false, build: rubble(91, 34, 0.26) },
  { id: 'rubble-b', fades: false, build: rubble(93, 38, 0.8) },
  { id: 'steps', fades: false, build: steps },
];
