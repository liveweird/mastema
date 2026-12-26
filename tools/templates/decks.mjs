// The floor of storey 1 in a room of two storeys (docs/milestones/m4-rooms.md, sections 3.2 and 4):
// `galleries`, floors of 0.4 m that overlap the walls under them and are open below, or the floor
// round a `pit`, which is solid down to the floor of storey 0 and lined with walls that face the pit.
// Every rim gets a floor edge (edges.mjs). All of them lie on whole metres.

import { edgeRun } from './edges.mjs';
import { MODULE, PROUD, round, standing } from './walls.mjs';

/**
 * How deep a gallery is: a little over 0.4 m, so that no tread of a stair that stands beside it
 * meets its foot by less than 5 cm.
 */
const THICK = 0.425;
/** How far past the footprint the boxes reach, and by how much those that meet overlap. */
const OVER = 0.05;
const MEET = 0.05;
/** How deep the floor of storey 0 is. */
const DEPTH = 0.3;
/** How far in from the border the face of an upper wall with no floor before it lies. */
const FACE = MODULE + 0.5 + PROUD;

/** The rectangles of the plan that have a floor on storey 1. */
export function deckRects({ galleries = [], pit }, { width, depth }) {
  if (!pit) return galleries;
  const {
    from: [x0, z0],
    to: [x1, z1],
  } = pit;
  return [
    { from: [0, 0], to: [x0, depth] },
    { from: [x1, 0], to: [width, depth] },
    { from: [x0, 0], to: [x1, z0] },
    { from: [x0, z1], to: [x1, depth] },
  ];
}

/** Whether a place lies on one of these rectangles. */
export const onRects = (rects, x, z) =>
  rects.some(({ from: [x0, z0], to: [x1, z1] }) => x > x0 && x < x1 && z > z0 && z < z1);

/** The box of a rectangle of floor, past the footprint where it lies on its border. */
function boxOf({ from: [x0, z0], to: [x1, z1] }, { width, depth }, [low, high]) {
  const reach = (at, end, sign) => (at === 0 || at === end ? at + sign * OVER : at);
  const [a, b] = [reach(x0, width, -1), reach(x1, width, 1)];
  const [c, d] = [reach(z0, depth, -1), reach(z1, depth, 1)];
  return {
    stone: 'none',
    centre: { x: round((a + b) / 2), y: round((low + high) / 2), z: round((c + d) / 2) },
    size: { x: round(b - a), y: round(high - low), z: round(d - c) },
  };
}

/** The boxes of the floor of storey 1. */
export function deckBoxes(description, size, storey) {
  const { pit } = description;
  if (!pit) {
    const span = [storey - THICK, storey];
    return deckRects(description, size).map((rect) => boxOf(rect, size, span));
  }
  // The floor round a pit is one solid: the parts between the two that run its whole depth reach
  // into them.
  const span = [-DEPTH, storey];
  const [west, east, ...between] = deckRects(description, size);
  const wider = ({ from: [x0, z0], to: [x1, z1] }) => ({
    from: [x0 - MEET, z0],
    to: [x1 + MEET, z1],
  });
  return [west, east, ...between.map(wider)].map((rect) => boxOf(rect, size, span));
}

/** The walls that line a pit on its sides towards −x and −z, which the camera sees. */
export function pitWalls({ pit }) {
  if (!pit) return [];
  const {
    from: [x0, z0],
    to: [x1, z1],
  } = pit;
  const along = (from, to) => {
    if ((to - from) % 2 !== 0) throw new Error(`A pit of ${String(to - from)} m takes no modules`);
    return Array.from({ length: (to - from) / 2 }, (_, i) => from + 2 * i + 1);
  };
  const module = (s) => ['storey-wall-a', 'storey-wall-b', 'storey-wall-c'][Math.floor(s / 2) % 3];
  // A wall is 1 m thick: its face is half of that before its middle.
  const behind = 0.5;
  return [
    ...along(z0, z1).map((s) => standing(module(s), { x: x0 - behind, z: s }, 270)),
    ...along(x0, x1).map((s) => standing(module(s + 1), { x: s, z: z0 - behind }, 0)),
  ];
}

/** Which way a rim can face, and the step to what lies that way. */
const WAYS = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };

/** The runs of whole metres in a list of them, as their ends. */
function runsOf(metres) {
  const runs = [];
  for (const metre of metres) {
    const last = runs.at(-1);
    if (last?.[1] === metre) last[1] = metre + 1;
    else runs.push([metre, metre + 1]);
  }
  return runs;
}

/**
 * The floor edges of the rims of the floor of storey 1: where it ends inside the footprint, and on
 * the border towards the camera, whose face is seen from outside.
 */
function rims(rects, { width, depth }, storey) {
  const raised = (i, j) => onRects(rects, i + 0.5, j + 0.5);
  return Object.entries(WAYS).flatMap(([side, [dx, dz]]) => {
    const alongZ = dx !== 0;
    const [across, along] = alongZ ? [width, depth] : [depth, width];
    return Array.from({ length: across }, (_, a) => {
      const metres = Array.from({ length: along }, (_, s) => s).filter((s) => {
        const [i, j] = alongZ ? [a, s] : [s, a];
        if (!raised(i, j)) return false;
        const [k, l] = [i + dx, j + dz];
        const outside = k < 0 || l < 0 || k >= width || l >= depth;
        return outside ? side.startsWith('+') : !raised(k, l);
      });
      const line = side.startsWith('+') ? a + 1 : a;
      return runsOf(metres).flatMap((run) => edgeRun(side, line, run, storey));
    }).flat();
  });
}

/**
 * The floor edges along the face of a full wall of storey 1 where no floor lies under it: they cover
 * the seam between it and the wall of storey 0.
 */
function cornices(rects, { width, depth }, storey) {
  return [
    ['+x', depth, (s) => [1.5, s + 0.5]],
    ['+z', width, (s) => [s + 0.5, 1.5]],
  ].flatMap(([side, length, place]) => {
    const bare = Array.from({ length: length - 2 }, (_, i) => i + 1).filter(
      (s) => !onRects(rects, ...place(s)),
    );
    return runsOf(bare).flatMap((run) => edgeRun(side, FACE, run, storey));
  });
}

/** Every floor edge of a room of two storeys. */
export function deckEdges(description, size, storey) {
  const rects = deckRects(description, size);
  return rects.length === 0 ? [] : [...rims(rects, size, storey), ...cornices(rects, size, storey)];
}
