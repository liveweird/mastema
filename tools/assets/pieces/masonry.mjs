// Stones laid as a mason would, each cut from one block of the `blocks` texture, so that no painted
// joint crosses a stone. The numbers below are read off that texture, in pixels.

import blocks from '../../../content/materials/blocks.json' with { type: 'json' };
import { extrude, stone } from './shapes.mjs';

const SPAN = blocks.metres;
const TEXELS = 1024;
/** The texture's courses, top to bottom, and the blocks in each, in pixels. */
const ROWS = [
  [10, 200, [[0, 135], [150, 478], [490, 792], [805, 1159]]],
  [215, 405, [[48, 282], [295, 668], [690, 858], [872, 1062]]],
  [422, 618, [[22, 380], [395, 578], [595, 1039]]],
  [636, 822, [[325, 765], [778, 968], [982, 1334]]],
  [840, 1015, [[10, 185], [200, 525], [540, 655], [670, 1024]]],
];
const metres = (texels) => (texels / TEXELS) * SPAN;
const BLOCKS = ROWS.flatMap(([top, bottom, columns]) =>
  columns.map(([left, right]) => ({
    u: metres(left),
    v: metres(top),
    w: metres(right - left),
    h: metres(bottom - top),
  })),
);

/** A texture place for every face of a stone: a block that holds it, squeezed only if none does. */
export function blockUv(min, max, next) {
  return (face) => {
    const size = [0, 1, 2].map((axis) => max[axis] - min[axis]);
    const width = face[1] === 'x' ? size[2] : size[0];
    const height = face[1] === 'y' ? size[2] : size[1];
    const fitting = BLOCKS.filter((block) => block.w >= width && block.h >= height * 0.93);
    const list = fitting.length
      ? fitting
      : [...BLOCKS].sort((a, b) => b.w - a.w).slice(0, 4);
    const block = list[Math.floor(next() * list.length)];
    const su = Math.min(1, block.w / width);
    const sv = Math.min(1, block.h / height);
    return {
      u: block.u + next() * (block.w - width * su),
      v: block.v + next() * Math.max(0, block.h - height * sv),
      su,
      sv,
    };
  };
}

/**
 * One stone of the blocks texture with its own block, rough and chipped. `material` may name another
 * that uses the same texture. `even` squeezes the texture as much along a face as across it, for a
 * stone so large that no block holds it.
 */
export function block(mesh, min, max, next, { material = 'blocks', even, ...options } = {}) {
  const uv = blockUv(min, max, next);
  const evenly = (face) => {
    const { su, sv, ...at } = uv(face);
    return { ...at, su: Math.min(su, sv), sv: Math.min(su, sv) };
  };
  stone(mesh, material, {
    min,
    max,
    bevel: 0.022,
    rough: 0.012,
    chip: 0.028,
    seed: Math.floor(next() * 1e6),
    uv: even ? evenly : uv,
    ...options,
  });
}

/** The height of each course of a 4 m wall, from the floor up. */
export const COURSES = [0.42, 0.38, 0.4, 0.41, 0.39, 0.4, 0.42, 0.38, 0.4, 0.4];
export const GAP = 0.016;
/**
 * The blocks that carry a stone across the seam between two pieces, one for each odd course. Its
 * two halves lie in two pieces, so it has the same texture, depth and height in every variant.
 */
const SEAM_BLOCKS = BLOCKS.filter((b) => b.w >= 0.72);

/** The height of the floor of course `i`. */
export const courseAt = (i) => COURSES.slice(0, i).reduce((sum, height) => sum + height, 0);

/**
 * The half of the stone that crosses the seam at x = ±1, on the side `end` (-1 or 1). `faces` are
 * those that only a broken wall shows.
 */
function seamStone(mesh, course, end, length, depth, faces) {
  const from = courseAt(course);
  const min = [end < 0 ? -1 : 1 - length, from + GAP / 2, -depth];
  const max = [end < 0 ? -1 + length : 1, from + COURSES[course] - GAP / 2, depth];
  const picked = SEAM_BLOCKS[(course * 5) % SEAM_BLOCKS.length];
  const uv = (face) => {
    const middle = picked.u + picked.w / 2;
    // Across the seam u runs on: x = 1 of one piece and x = -1 of the next meet at `middle`.
    const left = { '+z': min[0] - end, '-z': -max[0] - end }[face];
    return left === undefined
      ? { u: picked.u, v: picked.v, su: 1, sv: 1 }
      : { u: middle + left, v: picked.v, su: 1, sv: Math.min(1, picked.h / (max[1] - min[1])) };
  };
  stone(mesh, 'blocks', {
    min,
    max,
    bevel: 0.022,
    rough: 0.008,
    seed: course,
    open: [end < 0 ? '-x' : '+x'],
    faces: ['+z', '-z', end < 0 ? '-x' : '+x', ...faces],
    top: 'worn',
    uv,
  });
}

/** A stone of a broken wall, whose top shows the three that lie behind each other in its depth. */
export function rubbleCore(mesh, next, min, max, faces) {
  const cuts = [min[2], -0.17 + (next() - 0.5) * 0.14, 0.17 + (next() - 0.5) * 0.14, max[2]];
  for (let i = 0; i < 3; i++) {
    const top = max[1] - next() * 0.045;
    block(mesh, [min[0], min[1], cuts[i] + 0.004], [max[0], top, cuts[i + 1] - 0.004], next, {
      faces,
      cells: [2, 1, 2],
      rough: 0.035,
      chip: 0.08,
      bevel: 0.03,
      even: true,
      // Light falls along the top of a low wall, and the full relief would draw it as streaks.
      top: 'worn',
    });
  }
}

/** Cuts `from`..`to` into stones of `short` to `long`, with no joint near one in `below`. */
function lengths(from, to, next, below, short = 0.36, long = 0.74) {
  const total = to - from;
  for (let attempt = 0; attempt < 200; attempt++) {
    const count = Math.max(1, Math.round(total / (short + next() * (long - short))));
    const weights = Array.from({ length: count }, () => 0.6 + next() * 0.8);
    const sum = weights.reduce((a, b) => a + b, 0);
    let at = from;
    const spans = weights.map((weight) => {
      const span = [at, (at += (weight / sum) * total)];
      return span;
    });
    const fits = spans.every(([a, b]) => b - a >= short * 0.55 && b - a <= long * 1.2);
    const staggered = spans.slice(1).every(([a]) => below.every((joint) => Math.abs(joint - a) > 0.1));
    if (fits && (staggered || attempt > 150)) return spans;
  }
  return [[from, to]];
}

/** Whether a stone from `a` to `b` of a broken wall has nothing on some part of it. */
const shows = ({ above }, a, b) => above !== undefined && (a < above[0] || b > above[1]);

/**
 * The courses of a straight wall piece, 2 m wide and 1 m thick, whose faces lie at z = ±0.5.
 *
 * `split(course)` may return the stretches of x that the course's stones cover, and whether they
 * are only the back half of the wall; `missing` lists stones that have fallen out of the front.
 * Where no stretch reaches a seam, the wall is broken off, and no stone crosses it. `above`
 * of a stretch is what still stands on it: beyond that, the tops of its stones show.
 */
export function wallCourses(mesh, next, { split, missing = [], proud = 0.02 } = {}) {
  let below = [];
  COURSES.forEach((height, course) => {
    const from = courseAt(course) + (course === 0 ? 0 : GAP / 2);
    const to = courseAt(course) + height - (course === COURSES.length - 1 ? 0 : GAP / 2);
    const top = course === COURSES.length - 1;
    const crossing = course % 2 === 1;
    const reach = crossing ? [-1 + 0.2 + next() * 0.14, 1 - 0.2 - next() * 0.14] : [-1, 1];
    const stretches = split?.(course) ?? [{ x: [-1, 1] }];
    if (crossing) {
      for (const [i, end] of [-1, 1].entries()) {
        const at = stretches.find(({ x }) => x[i] === end);
        const length = Math.abs(end - reach[i]);
        if (at) seamStone(mesh, course, end, length, 0.49, top || shows(at, end, end) ? ['+y'] : []);
        else reach[i] = end;
      }
    }
    const joints = crossing ? [...reach] : [];
    for (const { x, z = [-0.5, 0.5], faces, above } of stretches) {
      const first = Math.max(x[0], reach[0]);
      const last = Math.min(x[1], reach[1]);
      if (last - first < 0.06) continue;
      const spans = lengths(first, last, next, below);
      spans.forEach(([a, b]) => {
        joints.push(a);
        const left = a === -1 ? a : a + GAP / 2;
        const right = b === 1 ? b : b - GAP / 2;
        const open = shows({ above }, a, b);
        const out = missing.find(([c, at]) => c === course && at > a && at < b);
        const back = z[0] + (z[0] === -0.5 ? next() * proud : 0);
        const front = z[1] - (z[1] === 0.5 ? next() * proud + (out ? 0.045 : 0) : 0);
        const sides = ['+z', '-z', ...(top || open ? ['+y'] : [])];
        if (a === x[0] || a === -1 || out) sides.push('-x');
        if (b === x[1] || b === 1 || out) sides.push('+x');
        if (faces) sides.push(...faces.filter((face) => !sides.includes(face)));
        if (open) {
          rubbleCore(mesh, next, [left, from, back], [right, to, front], sides);
          return;
        }
        // A broken stone: sunk into the wall, rough and with its corners gone.
        const broken = out ? { rough: 0.03, chip: 0.1, cells: [2, 2, 1] } : {};
        block(mesh, [left, from, back], [right, to, front], next, { faces: sides, ...broken });
      });
    }
    below = joints;
  });
}

/**
 * The mortar behind the joints: the wall itself, a little inside its stones. `top` is the material of
 * its upper face where that shows, or else its stretched texture would be drawn as streaks. `faces`
 * are those to build, all unless said.
 */
export function mortar(mesh, min, max, top, faces) {
  stone(mesh, 'blocks', {
    min,
    max,
    faces,
    bevel: 0.002,
    cells: [1, 1, 1],
    top,
    uv: (face) => ({ u: 0.03, v: 0.43, su: 0.5, sv: top && face === '+y' ? 0.5 : 0.3 }),
  });
}

/** Where a semicircular arch lies: its middle's height, the opening and its ring of bricks. */
export function archOutline(spring, inner, outer, from, to, steps) {
  const at = (radius, angle) => [radius * Math.cos(angle), spring + radius * Math.sin(angle)];
  const points = [];
  for (let i = 0; i <= steps; i++) points.push(at(outer, from + ((to - from) * i) / steps));
  for (let i = steps; i >= 0; i--) points.push(at(inner, from + ((to - from) * i) / steps));
  return points;
}

/** The bricks of an arch: wedges around the opening, a little proud of the wall. */
export function voussoirs(mesh, next, { spring, inner, outer, count, z0, z1 }) {
  for (let i = 0; i < count; i++) {
    const from = (Math.PI * i) / count + 0.012;
    const to = (Math.PI * (i + 1)) / count - 0.012;
    extrude(mesh, 'brick', archOutline(spring, inner, outer - next() * 0.025, from, to, 2), z0, z1, {
      u: next() * 1.5,
      v: next() * 1.5,
    });
  }
}
