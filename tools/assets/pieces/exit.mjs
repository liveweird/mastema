// The way out of a dungeon, the piece `well-grate`: the grate across the head of a stair well, the
// arch of pale stone that frames it and the stair that goes up behind it. Its boxes are the bars,
// rails and plate of the grate, so that light passes between them. The stone is only drawn, where no
// body can go: on the walls of the well's head (`stair-head`), behind the grate, over the heads of
// all, or flat on the floor. `tests/pieces-fit.test.ts` holds that.

import { archOutline, block } from './masonry.mjs';
import { random } from './mesh.mjs';
import { ellipsoid, extrude, stone, tube } from './shapes.mjs';

/** Where the bars stand, and the heights of the rails that hold them. */
const BARS = [-0.6, -0.36, -0.12, 0.12, 0.36, 0.6];
const RAILS = [0.28, 1.15, 1.95];

/**
 * Spiked bars on three rails, whose ends go into the walls beside them, and on their front, towards
 * +z, a lock plate with a ring at the height of a hand.
 */
function grate(mesh) {
  for (const x of BARS) {
    const path = [[x, -0.05, 0], [x, 1, 0], [x, 2.04, 0], [x, 2.2, 0]];
    tube(mesh, 'iron', path, [0.03, 0.03, 0.03, 0.006], 8);
  }
  for (const y of RAILS) {
    stone(mesh, 'iron', { min: [-0.77, y - 0.035, -0.055], max: [0.77, y + 0.035, 0.055], bevel: 0.008 });
    for (const x of BARS) {
      ellipsoid(mesh, 'iron', [x, y, 0.055], [0.018, 0.018, 0.012], 6, 4);
    }
  }
  stone(mesh, 'iron', { min: [-0.15, 1.02, -0.07], max: [0.15, 1.28, 0.07], bevel: 0.012, cells: [1, 1, 1] });
  const steps = 16;
  const path = Array.from({ length: steps + 1 }, (_, i) => {
    const angle = (i / steps) * 2 * Math.PI;
    return [0.075 * Math.sin(angle), 1.075 + 0.075 * Math.cos(angle), 0.09];
  });
  tube(mesh, 'iron', path, 0.016, 6);
  ellipsoid(mesh, 'iron', [0, 1.15, 0.075], [0.035, 0.035, 0.025], 8, 5);
}

/** The height at which the arch springs, and its radii inside and outside. */
const ARCH = { spring: 1.75, inner: 0.66, outer: 0.87 };

/** Iron rays from a half ring in the head of the arch: a rising sun, which no other bars have. */
function sunburst(mesh) {
  const { spring, inner } = ARCH;
  const at = (radius, angle) => [radius * Math.cos(angle), spring + radius * Math.sin(angle), 0];
  const hub = Array.from({ length: 13 }, (_, i) => at(0.24, (Math.PI * i) / 12));
  tube(mesh, 'iron', hub, 0.032, 6);
  for (let i = 1; i < 8; i++) {
    const angle = (Math.PI * i) / 8;
    tube(mesh, 'iron', [at(0.24, angle), at(inner + 0.02, angle)], [0.038, 0.022], 6);
  }
}

/** A jamb of pale stone on the end of each wall, and a round arch from one to the other. */
function archway(mesh, next) {
  const { spring, inner, outer } = ARCH;
  const courses = 4;
  const height = spring / courses;
  // The camera sees no face that looks down or towards -z.
  const pale = { material: 'pier', faces: ['+x', '-x', '+y', '+z'], cells: [1, 1, 1], chip: 0.02 };
  for (const side of [-1, 1]) {
    const across = (from, to) => [Math.min(side * from, side * to), Math.max(side * from, side * to)];
    for (let i = 0; i < courses; i++) {
      const [y0, y1] = [i * height + 0.006, (i + 1) * height - 0.006];
      const [left, right] = across(inner, outer);
      block(mesh, [left, y0, -0.16], [right, y1, 0.1], next, pale);
      if (i % 2 === 0) continue;
      // Every other stone runs back along the outer face of its wall, which the camera sees.
      const [near, far] = across(0.79, outer);
      block(mesh, [near, y0, -0.46], [far, y1, -0.17], next, pale);
    }
  }
  const count = 7;
  for (let i = 0; i < count; i++) {
    const from = (Math.PI * i) / count + 0.012;
    const to = (Math.PI * (i + 1)) / count - 0.012;
    // The keystone stands proud.
    const front = i === (count - 1) / 2 ? 0.14 : 0.1;
    extrude(mesh, 'pier', archOutline(spring, inner, outer, from, to, 3), -0.14, front, {
      u: next() * 1.5,
      v: next() * 1.5,
    });
  }
}

/** Two broad pale flags before the grate. */
function threshold(mesh, next) {
  for (const [left, right] of [
    [-0.88, -0.02],
    [0, 0.88],
  ]) {
    block(mesh, [left, -0.03, 0.06], [right, 0.035, 0.66], next, {
      material: 'pier',
      faces: ['+x', '-x', '+y', '+z'],
      cells: [2, 1, 2],
      even: true,
      rough: 0.005,
      chip: 0.02,
    });
  }
}

/** The stair up and out: from the back of the grate to the wall behind the well. */
const UP = { from: -0.14, rise: 0.25, run: 0.2, count: 9 };
/** A pale grey in the atlas of the props: daylight on the edge of a step, which no stone here is. */
const DAYLIT = { u: 0.062, v: 0.45, su: 0, sv: 0 };

function stairUp(mesh, next) {
  const { from, rise, run, count } = UP;
  for (let i = 0; i < count; i++) {
    const front = from - i * run;
    const top = (i + 1) * rise;
    const low = i === 0 ? -0.03 : i * rise - 0.03;
    block(mesh, [-0.72, low, front - run - 0.03], [0.72, top, front], next, {
      material: 'pier',
      faces: ['+y', '+z'],
      cells: [4, 1, 1],
      even: true,
      chip: 0.035,
    });
    // The pale edges tell the steps apart behind the bars, where little light reaches them.
    stone(mesh, 'props', {
      min: [-0.72, top - 0.03, front - 0.11],
      max: [0.72, top + 0.008, front + 0.008],
      faces: ['+y', '+z'],
      bevel: 0.006,
      cells: [1, 1, 1],
      uv: () => DAYLIT,
    });
  }
}

function wayOut(mesh) {
  const next = random(241);
  grate(mesh);
  sunburst(mesh);
  archway(mesh, next);
  threshold(mesh, next);
  stairUp(mesh, next);
}

export const EXIT = [{ id: 'well-grate', build: wayOut }];
