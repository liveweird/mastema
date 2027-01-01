// Cobwebs in a corner and overhead from one stone to another, half of the web that closes a
// doorway, and the webs over things: the tents over a chest and over a brazier, and the web before a
// torch on a wall. They are drawn and no more: nobody
// bumps into one, and no model of a room casts a shadow. What the web across a way stops, the box of
// its doorway stops; one over a thing stops nothing.

import { add, cross, dot, normalise, random, scale, sub } from './mesh.mjs';

/** How wide a thread is, in metres. */
const WIDE = 0.01;
/** How far into its stone a thread ends, so that none stops short of a chipped face. */
const SINK = 0.015;
/**
 * A web in a corner opens towards +x and +z. Its corner lies so far before its middle, along x and
 * along z, and its legs reach at most twice as far.
 */
export const REACH = 0.45;

const between = (a, b, share) => add(a, scale(sub(b, a), share));

/**
 * A thread through these points: a flat strip that is widest seen from `facing`, drawn from both
 * sides, or with `both` false from that one alone. With `lit`, the light takes each side as if it
 * looked that way.
 */
export function thread(mesh, points, facing, width = WIDE, material = 'bone', both = true, lit) {
  let along = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const [from, to] = [points[i], points[i + 1]];
    const way = sub(to, from);
    const length = Math.sqrt(dot(way, way));
    const side = scale(normalise(cross(facing, way)), width / 2);
    const corners = [add(from, side), sub(from, side), sub(to, side), add(to, side)];
    let normal = normalise(cross(sub(corners[1], corners[0]), sub(corners[2], corners[0])));
    let order = [0, 1, 2, 0, 2, 3];
    // The front is the side towards `facing`.
    if (dot(normal, facing) < 0) {
      normal = scale(normal, -1);
      order = [0, 2, 1, 0, 3, 2];
    }
    const uvs = [
      [0, along],
      [width, along],
      [width, along + length],
      [0, along + length],
    ];
    mesh.add(material, corners, Array(4).fill(lit ?? normal), uvs, order);
    if (both) {
      const back = lit ?? scale(normal, -1);
      mesh.add(material, corners, Array(4).fill(back), uvs, [...order].reverse());
    }
    along += length;
  }
}

/**
 * A web: a thread from `hub` to each point of `rim`, and round the hub a ring at each share of
 * `rings` of the way out, irregular, whose threads sag by `sag` metres at the outermost. `rim` is in
 * the order round the hub. Of the threads that `torn` names, as `[ring, place]`, only the start
 * hangs down.
 */
export function web(mesh, next, { hub, rim, rings, sag, torn = [], facing, width, material, lit }) {
  const strand = (points) => {
    thread(mesh, points, facing, width, material, true, lit);
  };
  for (const end of rim) strand([hub, end]);
  const at = rings.map((share) => rim.map((end) => between(hub, end, share + (next() - 0.5) * 0.09)));
  at.forEach((ring, j) => {
    ring.forEach((from, i) => {
      const to = ring[(i + 1) % ring.length];
      const drop = sag * rings[j] * (0.6 + 0.8 * next());
      if (torn.some(([ripped, place]) => ripped === j && place === i)) {
        const kink = add(between(from, to, 0.25), [0, -2.5 * drop - 0.04, 0]);
        const end = add(kink, [0.01, -0.07 - 0.08 * next(), 0.01]);
        strand([from, kink, end]);
        return;
      }
      strand([from, add(between(from, to, 0.5), [0, -drop, 0]), to]);
    });
  });
}

/**
 * A web across a corner. Its leg along x reaches from 1.5 to 2.6 m over the floor. Its leg along z
 * ends at 2 m, so that the same web can hang on a broken pier there.
 */
function cornerWeb(mesh) {
  const next = random(83);
  const face = -REACH - SINK;
  /** A point on the face that runs along x, and one on the face that runs along z. */
  const high = (out, y) => [-REACH + out, y, face];
  const low = (out, y) => [face, y, -REACH + out];
  /** A thread of the frame hangs a little between its ends, towards the corner. */
  const slack = (a, b, drop) => add(between(a, b, 0.5), [-drop, -drop, -drop]);

  const facing = normalise([1, 0.6, 1]);
  const [lowTop, lowFoot] = [low(0.9, 1.97), low(0.55, 1.52)];
  const [highTop, highFoot] = [high(0.88, 2.6), high(0.5, 1.56)];
  const top = slack(lowTop, highTop, 0.05);
  const foot = slack(highFoot, lowFoot, 0.06);
  thread(mesh, [lowTop, top, highTop], facing);
  thread(mesh, [highFoot, foot, lowFoot], facing);
  web(mesh, next, {
    hub: [-REACH + 0.27, 1.98, -REACH + 0.29],
    rim: [lowTop, top, highTop, high(0.68, 2.1), highFoot, foot, lowFoot],
    rings: [0.22, 0.42, 0.63, 0.83],
    sag: 0.045,
    torn: [
      [3, 1],
      [2, 4],
      [3, 5],
      [1, 6],
    ],
    facing,
  });
}

/**
 * A web overhead runs along z from one stone to another, and is seen from above. Its threads lie so
 * that the camera, towards +x and +z, sees their width, whichever way it is turned.
 */
const ABOVE = normalise([0.35, 1, 0.35]);
/** A hanging thread is upright, and seen from the side. */
const BESIDE = normalise([1, 0.4, 1]);
/**
 * Every flame of a room burns under a web overhead, and a thread that looked up would be black. One
 * between two piers is lit as if it looked down.
 */
const FROM_BELOW = [0, -1, 0];
/**
 * One that ends on a wall is seen against it, and lit from below it drew darker than the stone. It is
 * lit as if it looked away from that wall, which is at -z, and a little down.
 */
const OFF_THE_WALL = normalise([0, -0.3, 1]);
/** No thread comes nearer to the floor than this, for the tallest body passes under it. */
const OVERHEAD = 2.165;

/**
 * A web overhead. `near` and `far` are the places on the stone at its end towards -z and towards +z,
 * from -x to +x, each `[x, y]`; the stone lies `half` from its middle, and the ends sink `SINK` and as
 * much again into it, for its faces are rough. `right` and `left` are the places of its edges in the
 * air, from -z to +z. Round `hub`, which is off the middle, rings are spun out to `reach` places of
 * those. `guys` are long threads from one stone to the other, each `[near, far, sag]` by the places
 * of both. `ties` run across from one edge to the other, each `[left, right]`. `hanging` are torn
 * threads, each `[from, to, share, length]`: from a place at that share of the way between two
 * others.
 */
function overhead(mesh, next, shape) {
  const { half, near, far, right, left, hub, reach, rings, guys, ties, hanging, width, lit } = shape;
  const end = half + 2 * SINK;
  const at = {
    near: near.map(([x, y]) => [x, y, -end]),
    far: far.map(([x, y]) => [x, y, end]),
    right,
    left,
  };
  const place = ([list, i]) => at[list][i];
  const strand = (points, wide = width, facing = ABOVE) => {
    thread(mesh, points, facing, wide, 'bone', true, lit);
  };
  /** A thread that sags under its own weight by `sag` metres, drawn in three lengths. */
  const slack = (a, b, sag, wide) => {
    const low = (share, drop) => add(between(a, b, share), [(next() - 0.5) * 0.04, -drop, 0]);
    strand([a, low(0.3, sag * 0.8), low(0.65, sag), b], wide);
  };
  // Its two edges, from one stone to the other.
  for (const [list, i] of [
    ['right', at.near.length - 1],
    ['left', 0],
  ]) {
    const edge = [at.near[i], ...at[list], at.far[i === 0 ? 0 : at.far.length - 1]];
    for (let k = 0; k + 1 < edge.length; k++) {
      strand([edge[k], add(between(edge[k], edge[k + 1], 0.5), [0, -0.012, 0]), edge[k + 1]]);
    }
  }
  for (const [from, to, sag] of guys) slack(at.near[from], at.far[to], sag, width * 1.4);
  web(mesh, next, {
    hub,
    rim: reach.map(place),
    rings,
    sag: 0.03,
    facing: ABOVE,
    width,
    lit,
  });
  for (const [a, b] of ties) slack(at.left[a], at.right[b], 0.02 + 0.025 * next(), width);
  for (const [from, to, share, length] of hanging) {
    const top = between(place(from), place(to), share);
    const low = Math.max(OVERHEAD, top[1] - length);
    const kink = [top[0] + 0.03, (top[1] + low) / 2, top[2] + 0.015];
    strand([top, kink, [top[0] + 0.015, low, top[2] + 0.04]], width, BESIDE);
  }
}

/**
 * From a wall at -z to a pier at +z, 2.05 m apart: wide and high at the wall, and drawn together to
 * what still stands of the pier, of which a broken one has no more than half.
 */
function spanWeb(mesh) {
  overhead(mesh, random(1009), {
    half: 1.025,
    near: [
      [-0.45, 2.5],
      [-0.07, 2.6],
      [0.43, 2.42],
    ],
    far: [
      [-0.17, 2.26],
      [0.03, 2.32],
      [0.18, 2.22],
    ],
    right: [
      [0.32, 2.34, -0.62],
      [0.19, 2.23, -0.05],
      [0.23, 2.23, 0.55],
    ],
    left: [
      [-0.36, 2.37, -0.55],
      [-0.23, 2.25, 0.08],
      [-0.26, 2.27, 0.66],
    ],
    hub: [0.07, 2.28, -0.36],
    reach: [
      ['near', 0],
      ['near', 1],
      ['near', 2],
      ['right', 0],
      ['right', 1],
      ['far', 2],
      ['far', 0],
      ['left', 1],
      ['left', 0],
    ],
    rings: [0.24, 0.47, 0.74],
    guys: [
      [0, 2, 0.08],
      [2, 0, 0.11],
    ],
    ties: [
      [2, 2],
      [2, 1],
    ],
    hanging: [
      [['near', 0], ['near', 1], 0.6, 0.24],
      [['left', 0], ['left', 1], 0.4, 0.17],
      [['right', 0], ['near', 2], 0.5, 0.2],
    ],
    width: 0.013,
    lit: OFF_THE_WALL,
  });
}

/**
 * From one broken pier to another, 4 m from shaft to shaft. The one at -z has only the far half of
 * its last course, so the web reaches 0.5 m further, over the stump, and is 4.62 m long. It hangs
 * flat, for little room is between the tallest head and the top of a broken pier. Its hub is towards
 * -z, and the long way to the other stone has threads across it.
 */
function piersWeb(mesh) {
  overhead(mesh, random(1013), {
    half: 2.28,
    near: [
      [-0.3, 2.3],
      [0.08, 2.34],
      [0.57, 2.26],
    ],
    far: [
      [-0.3, 2.27],
      [-0.12, 2.33],
      [0.04, 2.23],
    ],
    right: [
      [0.43, 2.26, -1.5],
      [0.24, 2.22, -0.45],
      [0.21, 2.2, 0.5],
      [0.14, 2.23, 1.45],
    ],
    left: [
      [-0.27, 2.25, -1.35],
      [-0.2, 2.21, -0.35],
      [-0.33, 2.22, 0.65],
      [-0.31, 2.25, 1.55],
    ],
    hub: [0.08, 2.24, -1.05],
    reach: [
      ['near', 0],
      ['near', 1],
      ['near', 2],
      ['right', 0],
      ['right', 1],
      ['left', 1],
      ['left', 0],
    ],
    rings: [0.25, 0.5, 0.77],
    guys: [
      [0, 2, 0.08],
      [2, 0, 0.1],
      [1, 1, 0.07],
    ],
    ties: [
      [1, 2],
      [2, 1],
      [2, 2],
      [3, 2],
      [3, 3],
    ],
    hanging: [
      [['near', 1], ['near', 2], 0.4, 0.2],
      [['left', 1], ['left', 2], 0.55, 0.12],
      [['right', 2], ['right', 3], 0.5, 0.14],
    ],
    width: 0.014,
    lit: FROM_BELOW,
  });
}

/** Half of a web is half as wide as a doorway of 2.1 m, and as high as its wall. */
const HALF = 2.1 / 4;
const TOP = 3;
/** The height about which the whole web is spun, at the middle of the doorway. */
const HUB = 1.62;
/** As high as a thread is tied, so that none of its width stands over the wall. */
const HEAD = TOP - 0.015;
/** The radii of the rings about the hub, on both faces alike, so that they meet at the middle. */
const RINGS = [0.14, 0.27, 0.42, 0.58, 0.76, 0.96, 1.18, 1.42];

/**
 * A sheet of silk over the places of a grid: `at(u, v, i, j)` gives the point for u and v from 0 to
 * 1, at place i, j of the grid. It is seen from the side of `side` along z alone.
 */
function sheet(mesh, material, side, [across, up], at) {
  const points = [];
  for (let j = 0; j <= up; j++) {
    for (let i = 0; i <= across; i++) points.push(at(i / across, j / up, i, j));
  }
  const place = (i, j) => j * (across + 1) + i;
  const normals = points.map(() => [0, 0, 0]);
  const indices = [];
  for (let j = 0; j < up; j++) {
    for (let i = 0; i < across; i++) {
      const [a, b] = [place(i, j), place(i + 1, j)];
      const [c, d] = [place(i + 1, j + 1), place(i, j + 1)];
      for (const corners of [
        [a, b, c],
        [a, c, d],
      ]) {
        const [p, q, r] = corners.map((index) => points[index]);
        let face = cross(sub(q, p), sub(r, p));
        const turned = face[2] * side < 0;
        if (turned) face = scale(face, -1);
        for (const index of corners) normals[index] = add(normals[index], face);
        const [first, second, third] = corners;
        indices.push(first, ...(turned ? [third, second] : [second, third]));
      }
    }
  }
  mesh.add(
    material,
    points,
    normals.map((normal) => normalise(dot(normal, normal) > 0 ? normal : [0, 0, side])),
    // A material of one colour takes no texture.
    points.map(() => [0, 0]),
    indices,
  );
}

/**
 * The sheet that closes the half, on one face. It wrinkles towards the hub, sags in scallops under
 * the top, and on the front face its ragged inner edge reaches past the middle, over the other half.
 */
function closing(mesh, next, side) {
  const [across, up] = [7, 16];
  const phase = next() * Math.PI * 2;
  const reach = side > 0 ? 0.035 : 0;
  sheet(mesh, 'silk-shade', side, [across, up], (u, v, i, j) => {
    const inside = i > 0 && i < across && j > 0 && j < up;
    let x = -HALF + 2 * HALF * u + (inside ? (next() - 0.5) * 0.04 : 0);
    let y = TOP * v + (inside ? (next() - 0.5) * 0.06 : 0);
    if (i === across) x += reach * next();
    if (j === up) y -= 0.09 * Math.abs(Math.sin(u * Math.PI * 2.5 + phase)) + 0.02 * next();
    const angle = Math.atan2(y - HUB, x - HALF);
    const far = Math.min(1, Math.hypot(x - HALF, y - HUB) / 0.3);
    const wrinkle = 0.014 * Math.sin(angle * 13 + phase) * far + 0.008 * (next() - 0.5);
    return [x, y, side * ((side > 0 ? 0.046 : 0.035) + wrinkle)];
  });
}

/**
 * A torn sheet that is stretched between four places, `[x, y]` each, in the order round it. Its
 * edges are drawn in by `drawn` of the way to its middle, halfway along each, and are ragged.
 */
function rag(mesh, next, side, corners, { drawn = 0.16, depth = 0.066 } = {}) {
  const [across, up] = [6, 8];
  const middle = corners.reduce((sum, [x, y]) => [sum[0] + x / 4, sum[1] + y / 4], [0, 0]);
  const [a, b, c, d] = corners;
  const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  const phase = next() * Math.PI * 2;
  sheet(mesh, 'silk-sheet', side, [across, up], (u, v, i, j) => {
    let [x, y] = mix(mix(a, b, u), mix(d, c, u), v);
    // The edges hang in curves between the corners, the inside less so.
    const edge = Math.max(
      Math.sin(Math.PI * u) * Math.abs(2 * v - 1) ** 2,
      Math.sin(Math.PI * v) * Math.abs(2 * u - 1) ** 2,
    );
    [x, y] = mix([x, y], middle, drawn * edge);
    // Every other place of an edge is pulled further in, and it is frayed.
    const rim = i === 0 || j === 0 || i === across || j === up;
    if (rim) [x, y] = mix([x, y], middle, (i + j) % 2 === 0 ? 0 : 0.08 + 0.1 * next());
    x += (next() - 0.5) * 0.03;
    y += (next() - 0.5) * 0.03;
    // Folds that run across it, so that the light lies softly on it.
    const fold = 0.009 * Math.sin((u * 2.2 + v * 3.1) * Math.PI + phase);
    const belly = 0.018 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
    return [
      Math.min(HALF, Math.max(-HALF, x)),
      Math.min(TOP, Math.max(0, y)),
      side * (depth + belly + fold + 0.003 * (next() - 0.5)),
    ];
  });
}

/**
 * The threads of one face: spokes from the hub to the places of `rim`, rings between them, and the
 * strands `guys` that hold it all. So the two halves of a doorway read as one web.
 */
function spun(mesh, next, side, rim, guys) {
  const facing = [0, 0, side];
  const z = side * 0.102;
  const hub = [HALF, HUB, z];
  const spokes = rim.map(([x, y]) => {
    const end = [x, y, z - side * 0.03];
    const way = sub(end, hub);
    return { end, way, length: Math.hypot(way[0], way[1]) };
  });
  for (const { end } of spokes) thread(mesh, [hub, end], facing, 0.014, 'silk', false);
  const along = ({ way, length }, radius) =>
    add(hub, scale(way, Math.min(1, (radius + (next() - 0.5) * 0.05) / length)));
  for (const radius of RINGS) {
    const ring = spokes.map((spoke) => (spoke.length > radius ? along(spoke, radius) : spoke.end));
    for (let i = 0; i + 1 < spokes.length; i++) {
      if (spokes[i].length <= radius && spokes[i + 1].length <= radius) continue;
      const [from, to] = [ring[i], ring[i + 1]];
      // Drawn in towards the hub and hanging a little, as a thread under its own weight does.
      const sag = add(between(between(from, to, 0.5), hub, 0.07), [0, -0.012 - 0.02 * next(), 0]);
      thread(mesh, [from, sag, to], facing, 0.011, 'silk', false);
    }
  }
  for (const [from, to] of guys) {
    const ends = [
      [from[0], from[1], z],
      [to[0], to[1], z],
    ];
    const low = add(between(ends[0], ends[1], 0.5), [0, -0.07 - 0.04 * next(), 0]);
    thread(mesh, [ends[0], low, ends[1]], facing, 0.022, 'silk', false);
  }
}

/**
 * Half of a web across a doorway, from its jamb at -x to the middle at +x. Two of them close it, the
 * second turned by half a turn, so that each side of the doorway sees one of each face: the faces
 * differ, and the whole is no mirror image. It lets nothing be seen through it, as the rules say.
 */
function webHalf(mesh) {
  const next = random(419);
  closing(mesh, next, 1);
  closing(mesh, next, -1);

  const [left, right] = [-HALF, HALF];
  // Front: the upper outer corner, a band that hangs across and a drift at the foot.
  rag(mesh, next, 1, [[left, 2.05], [-0.15, 2.45], [0.33, TOP], [left, TOP]], { depth: 0.07 });
  rag(mesh, next, 1, [[left, 0.95], [right, 1.62], [right, 2.3], [left, 1.75]], { drawn: 0.3, depth: 0.06 });
  rag(mesh, next, 1, [[left, 0], [right, 0], [0.34, 0.62], [left, 1.2]], { depth: 0.072 });
  // Back: the same parts of the doorway in other shapes.
  rag(mesh, next, -1, [[left, 2.35], [right, 1.85], [right, 2.6], [left, TOP]], { drawn: 0.26, depth: 0.06 });
  rag(mesh, next, -1, [[left, 0.7], [0.1, 1.05], [0.4, 2.0], [left, 1.9]], { depth: 0.07 });
  rag(mesh, next, -1, [[left, 0], [right, 0], [right, 0.95], [left, 0.45]], { depth: 0.066 });

  const vertical = [
    [right, HEAD],
    [right, 0],
  ];
  const [up, down] = vertical;
  spun(
    mesh,
    next,
    1,
    [up, [0.15, 2.98], [-0.3, 2.93], [left, 2.45], [left, 1.75], [left, 1.05], [left, 0.3], [-0.1, 0], down],
    [
      [[left, HEAD], [right, 2.55]],
      [[left, 0.75], [0.1, 0]],
    ],
  );
  spun(
    mesh,
    next,
    -1,
    [up, [0.05, 2.97], [left, 2.85], [left, 2.1], [left, 1.4], [left, 0.65], [-0.3, 0], [0.2, 0], down],
    [
      [[left, 2.2], [0.1, HEAD]],
      [[left, 0.2], [right, 0.5]],
    ],
  );
}

/**
 * The silk of a web over a thing on a floor is lit as the floor is, from every side of it: a face that
 * looked away from the light would be black against the floor.
 */
const SKY = [0, 1, 0];

/**
 * How many cells a sheet of a tent has across and down, and the share of them that are holes: few,
 * and many in its lowest row, which is torn.
 */
const LACE = { across: 4, down: 4, holes: 0.08, frayed: 0.55 };

/** A holed sheet of silk over a grid: `at(column, row)` gives its place there. */
function holed(mesh, next, at) {
  const points = [];
  for (let row = 0; row <= LACE.down; row++) {
    for (let column = 0; column <= LACE.across; column++) points.push(at(column, row));
  }
  const place = (column, row) => row * (LACE.across + 1) + column;
  for (let row = 0; row < LACE.down; row++) {
    for (let column = 0; column < LACE.across; column++) {
      const holes = row === LACE.down - 1 ? LACE.frayed : LACE.holes;
      const [a, b] = [place(column, row), place(column + 1, row)];
      const [c, d] = [place(column + 1, row + 1), place(column, row + 1)];
      for (const corners of [
        [a, b, c],
        [a, c, d],
      ]) {
        if (next() < holes) continue;
        const face = corners.map((index) => points[index]);
        const uvs = face.map(() => [0, 0]);
        const lit = face.map(() => SKY);
        mesh.add('silk-sheet', face, lit, uvs, [0, 1, 2]);
        mesh.add('silk-sheet', face, lit, uvs, [0, 2, 1]);
      }
    }
  }
}

/**
 * A web over a thing that stands on a floor is a tent. Its silk lies on the highest edges of the
 * thing, `supports`, and along `over` from one to another, and runs from them to a few places on the
 * floor: each of `mains` is `[degrees, radius, support]`, in the order round. Between them it sags in
 * and down, by the share `slack` of the support's height. Cross threads hang from one to the next at
 * the shares `rungs` of the way out, but for those that `torn` names as `[sector, rung]`: with
 * `droop` in a curve that hangs about so far, in metres, else with one kink. `lace` hangs holed
 * sheets near the top, as `[sector, from, to]`. Their lower edge is drawn up between the threads by
 * the share `drawn`, and no point of them comes nearer to the middle than `clear`, or the thing
 * would hide it.
 */
function tent(mesh, next, shape) {
  const { supports, over, mains, slack, rungs, torn, lace, droop = 0, drawn = 0.5, clear = 0 } = shape;
  const starts = mains.map(([, , support]) => supports[support]);
  const ends = mains.map(([degrees, radius]) => {
    const angle = (degrees * Math.PI) / 180;
    return [radius * Math.cos(angle), 0.006, radius * Math.sin(angle)];
  });
  /** The point of main thread `i` at the share `out` of the way from its support to the floor. */
  const on = (i, out) => {
    const at = between(starts[i], ends[i], out);
    // It hangs the more, the farther from its support.
    const sag = slack * starts[i][1] * 4 * out * (1 - out) * (0.45 + 0.55 * out);
    return [at[0], Math.max(0.006, at[1] - sag), at[2]];
  };
  const facing = ([x, , z]) => normalise([x, 1.2 * Math.hypot(x, z) + 0.2, z]);
  const strand = (points, width) => {
    thread(mesh, points, facing(points[points.length - 1]), width, 'silk', true, SKY);
  };
  /** A point between two, hanging `drop` below the straight way and drawn in towards the middle. */
  const hung = (a, b, share, drop) => {
    const at = between(a, b, share);
    return [at[0] * 0.95, Math.max(0.006, at[1] - drop), at[2] * 0.95];
  };

  for (const [from, to] of over) {
    const [a, b] = [supports[from], supports[to]];
    strand([a, add(between(a, b, 0.5), [0, -0.012, 0]), b], 0.018);
  }
  for (let i = 0; i < mains.length; i++) {
    const points = [0, 0.14, 0.3, 0.48, 0.68, 0.85, 1].map((out) => on(i, out));
    for (let k = 0; k + 1 < points.length; k++) strand([points[k], points[k + 1]], 0.022);
  }
  for (let i = 0; i < mains.length; i++) {
    const j = (i + 1) % mains.length;
    rungs.forEach((share, rung) => {
      const [from, to] = [on(i, share + (next() - 0.5) * 0.13), on(j, share + (next() - 0.5) * 0.13)];
      if (torn.some(([sector, ripped]) => sector === i && ripped === rung)) {
        // Only its start still hangs.
        const kink = hung(from, to, 0.3, 0.09 + 0.05 * next());
        const end = add(kink, [0.01, -0.09 - 0.07 * next(), 0.01]);
        strand([from, kink, [end[0], Math.max(0.006, end[1]), end[2]]], 0.013);
        return;
      }
      if (droop === 0) {
        strand([from, hung(from, to, 0.4 + 0.2 * next(), 0.035 + 0.04 * next()), to], 0.013);
        return;
      }
      const deep = droop * (0.7 + 0.6 * next());
      const curve = [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => {
        const at = between(from, to, u);
        return [at[0], Math.max(0.006, at[1] - deep * 4 * u * (1 - u)), at[2]];
      });
      for (let k = 0; k + 1 < curve.length; k++) strand([curve[k], curve[k + 1]], 0.013);
    });
  }
  for (const [sector, from, to] of lace) {
    const [i, j] = [sector, (sector + 1) % mains.length];
    holed(mesh, next, (column, row) => {
      const [u, v] = [column / LACE.across, row / LACE.down];
      const edge = column === 0 || column === LACE.across;
      // Its lower edge is drawn up between its threads, as silk is that hangs from them.
      const reach = to - (to - from) * drawn * Math.sin(Math.PI * u);
      const out = from + (reach - from) * v + (row === 0 ? 0 : (next() - 0.5) * 0.07);
      const at = between(on(i, out), on(j, out), u + (edge ? 0 : (next() - 0.5) * 0.09));
      // It bellies down between its threads, and lies just over them at its edges.
      const belly = Math.sin(Math.PI * u) * (0.01 + 0.03 * v);
      const wider = Math.max(1, clear / Math.hypot(at[0], at[2]));
      return [at[0] * wider, Math.max(0.006, at[1] + 0.012 - belly), at[2] * wider];
    });
  }
}

/** A point of the rim of a brazier's bowl, `degrees` round it. */
const onRim = (degrees) => {
  const angle = (degrees * Math.PI) / 180;
  return [0.44 * Math.cos(angle), 1.12, 0.44 * Math.sin(angle)];
};

/**
 * The tent over the chest of a treasure (`reliquary`, furniture.mjs): the cross on its roof, the two
 * ends of its ridge and the four corners of its eaves hold it up.
 */
function chestWeb(mesh) {
  tent(mesh, random(577), {
    supports: [
      [0, 0.875, 0],
      [0.345, 0.695, 0],
      [-0.345, 0.695, 0],
      [0.345, 0.505, 0.195],
      [-0.345, 0.505, 0.195],
      [-0.345, 0.505, -0.195],
      [0.345, 0.505, -0.195],
    ],
    over: [
      [0, 1],
      [0, 2],
      [1, 3],
      [1, 6],
      [2, 4],
      [2, 5],
      [3, 4],
      [5, 6],
      [0, 4],
      [0, 6],
    ],
    mains: [
      [4, 0.66, 1],
      [44, 0.6, 3],
      [103, 0.93, 4],
      [152, 0.66, 4],
      [193, 0.6, 2],
      [236, 0.74, 5],
      [292, 0.58, 6],
      [328, 0.98, 6],
    ],
    slack: 0.2,
    rungs: [0.24, 0.45, 0.72],
    torn: [
      [1, 1],
      [1, 2],
      [5, 0],
      [3, 2],
    ],
    lace: [
      [0, 0.02, 0.6],
      [1, 0, 0.3],
      [2, 0.05, 0.6],
      [4, 0.05, 0.48],
      [6, 0.08, 0.55],
      [7, 0.02, 0.45],
    ],
  });
}

/** The sheets across the mouth of the bowl, each from one way round it to another, in degrees. */
const ON_THE_MOUTH = [
  [20, 105],
  [190, 262],
];

/** The tent over a brazier: it lies on the rim of the bowl and across its mouth. */
function brazierWeb(mesh) {
  const at = [12, 58, 101, 158, 199, 251, 309, 340];
  const next = random(953);
  for (const [from, to] of ON_THE_MOUTH) {
    const mouth = (column, row) => {
      const u = column / LACE.across;
      // From the rim in towards the middle, the farther in the nearer to its two sides.
      const inward = 0.3 + 0.55 * (1 - Math.sin(Math.PI * u)) ** 2;
      const out = 1 - (1 - inward) * (row / LACE.down) + (next() - 0.5) * 0.08;
      const [x, , z] = onRim(from + (to - from) * u);
      return [x * out, 1.09 + 0.025 * out, z * out];
    };
    holed(mesh, next, mouth);
  }
  tent(mesh, next, {
    supports: at.map(onRim),
    over: [
      ...at.map((_, i) => [i, (i + 1) % at.length]),
      [0, 4],
      [2, 6],
      [1, 5],
      [3, 7],
    ],
    mains: [
      [6, 0.86, 0],
      [61, 0.76, 1],
      [97, 1.08, 2],
      [163, 0.84, 3],
      [197, 0.78, 4],
      [255, 0.96, 5],
      [305, 0.74, 6],
      [344, 1.08, 7],
    ],
    // Under the rim it hangs out past the bowl, which would hide it from above.
    slack: 0.11,
    // Below the sheets alone.
    rungs: [0.58, 0.8],
    droop: 0.13,
    // The side towards the camera is open, so that the foot shows: it has no sheet and one thread.
    torn: [
      [0, 0],
      [4, 1],
    ],
    lace: [1, 2, 3, 4, 5, 6, 7].map((sector) => [sector, 0.01, 0.48]),
    drawn: 0.12,
    clear: 0.48,
  });
}

/** The places round the web before a wall torch, `[x, y]` each, in the order round it. */
const FRAME = [
  [-0.48, 1.18],
  [0.02, 1.13],
  [0.49, 1.2],
  [0.43, 0.78],
  [0.5, 0.34],
  [0.33, 0.02],
  [-0.06, 0.1],
  [-0.47, 0],
  [-0.41, 0.45],
  [-0.5, 0.82],
];

/**
 * The web before a torch on a wall, flat and seen from +z, its foot at y 0. It is open in the
 * middle, so that one sees the torch behind it, and two rags hang in its corners.
 */
function webWall(mesh) {
  const next = random(881);
  const facing = [0, 0, 1];
  const rim = FRAME.map(([x, y]) => [x, y, 0]);
  thread(mesh, [...rim, rim[0]], facing, 0.018, 'silk');
  web(mesh, next, {
    // Over the head of the torch, which is at 0.66.
    hub: [0.1, 0.86, 0.012],
    rim,
    rings: [0.17, 0.33, 0.49, 0.65, 0.81],
    sag: 0.04,
    torn: [
      [3, 2],
      [2, 6],
      [4, 8],
    ],
    facing,
    width: 0.014,
    material: 'silk',
  });
  rag(mesh, next, 1, [[-0.48, 0.72], [-0.2, 0.92], [0.04, 1.13], [-0.48, 1.18]], { depth: 0.006 });
  rag(mesh, next, 1, [[0.1, 0.07], [0.33, 0.02], [0.5, 0.34], [0.46, 0.55]], { depth: 0.006 });
}

export const WEBS = [
  { id: 'cobweb-corner', build: cornerWeb },
  { id: 'cobweb-span', build: spanWeb },
  { id: 'cobweb-piers', build: piersWeb },
  { id: 'web-half', build: webHalf },
  { id: 'web-chest', build: chestWeb },
  { id: 'web-brazier', build: brazierWeb },
  { id: 'web-wall', build: webWall },
];
