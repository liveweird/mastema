// Cobwebs. They are drawn and no more: nobody bumps into one, and no model of a room casts a shadow.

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
 * sides.
 */
export function thread(mesh, points, facing, width = WIDE, material = 'bone') {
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
    mesh.add(material, corners, Array(4).fill(normal), uvs, order);
    mesh.add(material, corners, Array(4).fill(scale(normal, -1)), uvs, [...order].reverse());
    along += length;
  }
}

/**
 * A web: a thread from `hub` to each point of `rim`, and round the hub a ring at each share of
 * `rings` of the way out, irregular, whose threads sag by `sag` metres at the outermost. `rim` is in
 * the order round the hub. Of the threads that `torn` names, as `[ring, place]`, only the start
 * hangs down.
 */
export function web(mesh, next, { hub, rim, rings, sag, torn = [], facing, width }) {
  for (const end of rim) thread(mesh, [hub, end], facing, width);
  const at = rings.map((share) => rim.map((end) => between(hub, end, share + (next() - 0.5) * 0.09)));
  at.forEach((ring, j) => {
    ring.forEach((from, i) => {
      const to = ring[(i + 1) % ring.length];
      const drop = sag * rings[j] * (0.6 + 0.8 * next());
      if (torn.some(([ripped, place]) => ripped === j && place === i)) {
        const kink = add(between(from, to, 0.25), [0, -2.5 * drop - 0.04, 0]);
        thread(mesh, [from, kink, add(kink, [0.01, -0.07 - 0.08 * next(), 0.01])], facing, width);
        return;
      }
      thread(mesh, [from, add(between(from, to, 0.5), [0, -drop, 0]), to], facing, width);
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

export const WEBS = [{ id: 'cobweb-corner', build: cornerWeb }];
