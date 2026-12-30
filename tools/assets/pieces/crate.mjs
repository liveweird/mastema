// A crate of plain planks in a frame of beams, with a brace across each side. It stands on the floor,
// and it is the simulation that sets it alight and the game that turns it black.

import { stone, tube } from './shapes.mjs';

/** Half its width, and its height, in metres. */
const HALF = 0.35;
const HEIGHT = 0.7;
/** How thick a beam of the frame is. */
const BEAM = 0.085;
/** How far the planks lie behind the frame, and how thick the gaps between them are. */
const INSET = 0.028;
const GAP = 0.016;

/** A board with sharp edges, of which only these faces are seen: they make the file small. */
const board = (mesh, min, max, faces) => {
  const open = ['-x', '+x', '-y', '+y', '-z', '+z'];
  stone(mesh, 'wood', { min, max, faces, open, cells: [1, 1, 1] });
};

/** The twelve beams along its edges. */
function frame(mesh) {
  const inner = HALF - BEAM;
  const beam = (min, max, faces) => {
    stone(mesh, 'wood', { min, max, faces, bevel: 0.012, cells: [1, 1, 1] });
  };
  for (const x of [-HALF, inner]) {
    for (const z of [-HALF, inner]) {
      beam([x, 0, z], [x + BEAM, HEIGHT, z + BEAM], ['+x', '-x', '+y', '+z', '-z']);
    }
  }
  for (const y of [0, HEIGHT - BEAM]) {
    // Nobody sees what stands on the floor.
    const upright = y === 0 ? ['+y'] : ['+y', '-y'];
    for (const at of [-HALF, inner]) {
      beam([-inner, y, at], [inner, y + BEAM, at + BEAM], [...upright, '+z', '-z']);
      beam([at, y, -inner], [at + BEAM, y + BEAM, inner], [...upright, '+x', '-x']);
    }
  }
}

/** Three planks on a side, lying, and a brace from corner to corner over them. */
function side(mesh, axis, sign) {
  const other = axis === 0 ? 2 : 0;
  const face = `${sign > 0 ? '+' : '-'}${axis === 0 ? 'x' : 'z'}`;
  const out = HALF - INSET;
  const low = BEAM - 0.01;
  const each = (HEIGHT - 2 * low - 2 * GAP) / 3;
  for (let plank = 0; plank < 3; plank++) {
    const min = [0, low + plank * (each + GAP), 0];
    const max = [0, min[1] + each, 0];
    min[other] = -HALF + low;
    max[other] = HALF - low;
    min[axis] = sign > 0 ? out - 0.02 : -out;
    max[axis] = sign > 0 ? out : -out + 0.02;
    board(mesh, min, max, [face]);
  }
  const end = (along, y) => {
    const point = [0, y, 0];
    point[other] = along;
    point[axis] = sign * (HALF - 0.022);
    return point;
  };
  const reach = HALF - BEAM;
  const path = [end(-sign * reach, BEAM), end(sign * reach, HEIGHT - BEAM)];
  tube(mesh, 'wood', path, 0.022, 4);
}

function crate(mesh) {
  frame(mesh);
  for (const axis of [0, 2]) for (const sign of [-1, 1]) side(mesh, axis, sign);
  // The lid: four planks.
  const wide = HALF - BEAM + 0.01;
  const each = (2 * wide - 3 * GAP) / 4;
  for (let plank = 0; plank < 4; plank++) {
    const x = -wide + plank * (each + GAP);
    board(mesh, [x, HEIGHT - INSET - 0.02, -wide], [x + each, HEIGHT - INSET, wide], ['+y']);
  }
  // Behind the gaps, so that nothing shows through.
  const core = HALF - INSET - 0.022;
  const low = [-core, 0, -core];
  const high = [core, HEIGHT - INSET - 0.022, core];
  board(mesh, low, high, ['+x', '-x', '+y', '+z', '-z']);
}

export const CRATES = [{ id: 'crate', build: crate }];
