// Where a floor ends in the air, or a face of stone shows, the piece `floor-edge` covers it: a coping
// along the rim and a course under it. It is 2 m long and only drawn. It stands on the floor that it
// ends, its place on the rim, and faces the way that the rim falls away (docs/design/look.md).

import { round, standing } from './walls.mjs';

/** How long a floor edge is, in metres. */
const LONG = 2;
/** How it is turned to face each way. */
const TURNS = { '+x': 270, '-x': 90, '+z': 0, '-z': 180 };
/**
 * No two drawn faces lie in one plane: an edge along z lies this much lower than one along x, for
 * they cross at a corner, and one that overlaps the edge before it stands this much behind it.
 */
const CROSSING = 0.003;
const BEHIND = 0.005;

/**
 * The floor edges of a run from `from` to `to` along the line at `line`, which faces `side`: one
 * every 2 m, and the last one ends with the run.
 */
export function edgeRun(side, line, [from, to], y) {
  const alongZ = side.endsWith('x');
  const count = Math.ceil((to - from) / LONG - 1e-9);
  return Array.from({ length: count }, (_, i) => {
    const last = i === count - 1;
    const s = last ? to - LONG / 2 : from + LONG * i + LONG / 2;
    const overlaps = last && s - LONG / 2 < from + LONG * i - 1e-9;
    const back = overlaps ? BEHIND : 0;
    const out = side.startsWith('+') ? line - back : line + back;
    const height = y - (alongZ ? CROSSING : 0) - (overlaps ? CROSSING / 2 : 0);
    const place = alongZ ? { x: out, z: s } : { x: s, z: out };
    return standing('floor-edge', { ...place, y: round(height) }, TURNS[side]);
  });
}

/**
 * How far out from a face the edges that dress it stand: the slabs on a box of a room's own end
 * 3 cm past it, and the edge has to stand clear of their ends.
 */
const CLEAR = 0.01;
/** The courses that dress a face: each as high as a floor edge, the lower one behind the upper. */
const COURSE = { drop: 0.035, high: 0.36, back: 0.008 };

/**
 * The faces of a box of a room's own that the camera sees, towards +x and +z, dressed with floor
 * edges from its top down to the floor.
 */
export function dressed({ from: [x0, z0], to: [x1, z1], top }) {
  // The last course reaches the floor or below it.
  const courses = Math.ceil((top - COURSE.drop) / COURSE.high - 1e-9);
  return Array.from({ length: courses }, (_, course) => {
    const y = top - COURSE.drop - course * COURSE.high;
    const out = CLEAR - course * COURSE.back;
    return [...edgeRun('+x', x1 + out, [z0, z1], y), ...edgeRun('+z', z1 + out, [x0, x1], y)];
  }).flat();
}
