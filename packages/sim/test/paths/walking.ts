// Random places of several floors, and a body that follows a route through them as a brain does
// (`brain/path.ts`). Stairs, pits, rims, galleries and walls stand at every offset to the lattice of
// the cells.
import {
  type Body,
  type Box,
  CLEARANCE,
  createPaths,
  createSim,
  type PathQuery,
  type Point,
  STEP,
  step,
  type Waypoint,
} from '../../src';
import { createRoute, waypointTo } from '../../src/brain/path';
import { createView } from '../../src/brain/view';
import { withinStep } from '../../src/footing';
import { createRng, type Rng } from '../../src/rng';
import { createAwareness } from '../../src/senses';
import { FakeWorld } from '../../src/testing/fake-world';
import { GOBLINS } from '../brain/scenes';
import { RULES, spawn, WARRIOR } from '../fixtures';
import { box } from './scenes';

/** The bodies of the game's sizes. */
export const SIZES: readonly Body[] = [
  { radius: 0.3, height: 1.2 },
  { radius: 0.4, height: 1.8 },
  { radius: 0.45, height: 1.9 },
  { radius: 0.55, height: 2.1 },
];

const RISE = 0.125;
const RUN = 0.3;
/** Half the side of a place, in metres. */
const HALF = 7;

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** What is left of the rectangle round a hole. */
function without(a: Rect, hole: Rect): Rect[] {
  if (hole.x1 <= a.x0 || hole.x0 >= a.x1 || hole.z1 <= a.z0 || hole.z0 >= a.z1) return [a];
  const x0 = Math.max(a.x0, hole.x0);
  const x1 = Math.min(a.x1, hole.x1);
  return [
    { x0: a.x0, x1: hole.x0, z0: a.z0, z1: a.z1 },
    { x0: hole.x1, x1: a.x1, z0: a.z0, z1: a.z1 },
    { x0, x1, z0: a.z0, z1: hole.z0 },
    { x0, x1, z0: hole.z1, z1: a.z1 },
  ].filter((r) => r.x1 - r.x0 > 0.001 && r.z1 - r.z0 > 0.001);
}

/**
 * A stair from `low` up to the face of something `high` at x, z, which it meets from the side `side`:
 * -x, +x, -z or +z.
 */
function flight(
  side: number,
  x: number,
  z: number,
  low: number,
  high: number,
  width: number,
): Box[] {
  const count = Math.round((high - low) / RISE) - 1;
  return Array.from({ length: Math.max(0, count) }, (_, tread) => {
    const far = (count - tread) * RUN;
    const near = far - RUN - 0.05;
    const top = low + (tread + 1) * RISE;
    const [from, to] = side % 2 === 0 ? [-far, -near] : [near, far];
    return side < 2
      ? box(x + from, x + to, z - width / 2, z + width / 2, low - 0.3, top)
      : box(x - width / 2, x + width / 2, z + from, z + to, low - 0.3, top);
  });
}

export function placeFor(seed: number): Box[] {
  const rng: Rng = createRng(seed + 1);
  // Half the places lie on a lattice, so that sides fall on the middles and the borders of cells.
  const lattice = [0, 0, 0.05, 0.125, 0.25][Math.floor(rng.next() * 5)] ?? 0;
  const snap = (v: number): number => (lattice > 0 ? Math.round(v / lattice) * lattice : v);
  const between = (min: number, max: number): number => snap(min + rng.next() * (max - min));
  const upTo = (most: number): number => Math.floor(rng.next() * (most + 1));
  const boxes: Box[] = [];
  let floor: Rect[] = [{ x0: -HALF - 0.5, x1: HALF + 0.5, z0: -HALF - 0.5, z1: HALF + 0.5 }];

  // Pits, some with a way out.
  for (let left = upTo(2); left > 0; left -= 1) {
    const wide = between(0.5, 6);
    const deep = between(0.5, 3);
    const x = between(1 - HALF, HALF - 1 - wide);
    const z = between(1 - HALF, HALF - 1 - deep);
    const hole = { x0: x, x1: x + wide, z0: z, z1: z + deep };
    floor = floor.flatMap((a) => without(a, hole));
    const depth = [0.375, 0.5, 0.75, 1.5][Math.floor(rng.next() * 4)] ?? 0.5;
    boxes.push(box(x - 0.025, hole.x1 + 0.025, z - 0.025, hole.z1 + 0.025, -depth - 0.3, -depth));
    const long = (Math.round(depth / RISE) - 1) * RUN;
    if (rng.next() < 0.7 && long + 0.8 < wide) {
      const width = Math.min(deep, between(1, 2));
      boxes.push(...flight(0, hole.x1, z + deep / 2, -depth, 0, width));
    }
  }
  for (const a of floor) boxes.push(box(a.x0, a.x1, a.z0, a.z1, -0.3, 0));
  boxes.push(
    box(-HALF - 0.5, -HALF, -HALF - 0.5, HALF + 0.5, 0, 6),
    box(HALF, HALF + 0.5, -HALF - 0.5, HALF + 0.5, 0, 6),
    box(-HALF - 0.5, HALF + 0.5, -HALF - 0.5, -HALF, 0, 6),
    box(-HALF - 0.5, HALF + 0.5, HALF, HALF + 0.5, 0, 6),
  );
  // Terraces and galleries, most with a stair.
  for (let left = upTo(3); left > 0; left -= 1) {
    const wide = between(1, 5);
    const deep = between(1, 4);
    const x = between(-HALF, HALF - wide);
    const z = between(-HALF, HALF - deep);
    const top = RISE * (1 + Math.floor(rng.next() * 24));
    const gallery = rng.next() < 0.5 && top >= 1.5;
    boxes.push(box(x, x + wide, z, z + deep, gallery ? top - 0.3 : -0.3, top));
    if (rng.next() > 0.85) continue;
    const side = Math.floor(rng.next() * 4);
    const width = between(0.9, 2.2);
    const atX = side === 0 ? x : side === 1 ? x + wide : between(x, x + wide);
    const atZ = side === 2 ? z : side === 3 ? z + deep : between(z, z + deep);
    boxes.push(...flight(side, atX, atZ, 0, top, width));
  }
  // Low things to step onto.
  for (let left = upTo(3); left > 0; left -= 1) {
    const x = between(-HALF, HALF - 1.5);
    const z = between(-HALF, HALF - 1.5);
    const top = [0.125, 0.2, 0.25, 0.3, 0.45][Math.floor(rng.next() * 5)] ?? 0.2;
    boxes.push(box(x, x + between(0.3, 1.5), z, z + between(0.3, 1.5), 0, top));
  }
  // Walls and posts.
  for (let left = upTo(4); left > 0; left -= 1) {
    const long = between(0.5, 5);
    const thick = between(0.25, 0.6);
    const x = between(-HALF, HALF - 1);
    const z = between(-HALF, HALF - 1);
    const across = rng.next() < 0.5;
    boxes.push(box(x, x + (across ? long : thick), z, z + (across ? thick : long), 0, 3));
  }
  return boxes.filter(({ size }) => size.x > 0.01 && size.z > 0.01);
}

/** Places on whose ground this body stands with room. */
export function standingIn(
  boxes: readonly Box[],
  body: Body,
  seed: number,
  count: number,
): Point[] {
  const world = new FakeWorld(boxes);
  const rng = createRng(seed);
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };
  const grown = { radius: body.radius + CLEARANCE, height: body.height };
  const places: Point[] = [];
  for (let tried = 0; tried < 40 * count && places.length < count; tried += 1) {
    const x = (rng.next() * 2 - 1) * HALF;
    const z = (rng.next() * 2 - 1) * HALF;
    const tops = boxes
      .filter(
        ({ centre, size }) =>
          Math.abs(x - centre.x) <= size.x / 2 && Math.abs(z - centre.z) <= size.z / 2,
      )
      .map(({ centre, size }) => centre.y + size.y / 2);
    const y = tops[Math.floor(rng.next() * tops.length)];
    if (y === undefined) continue;
    const at = { x, y, z };
    if (world.ground(0, at) === y && !world.sweep(grown, at, at, hit)) places.push(at);
  }
  return places;
}

export interface Walked {
  /** Whether it came there. */
  arrived: boolean;
  /** The ticks it took, and the longest time for which it stood still. */
  ticks: number;
  stood: number;
  /** Its ticks over those that the way takes at its speed. */
  share: number;
  fell: boolean;
  at: Point;
  toward: Waypoint;
}

/** For how long one may take on a short way all the same: it turns round a corner. */
const CORNER = 30;

/**
 * Follows the route from `from` to `to` as a brain does, at a walk or a run, or gives `null` where
 * there is none.
 */
export function follow(
  boxes: readonly Box[],
  body: Body,
  from: Point,
  to: Point,
  pace: 'walk' | 'run' = 'walk',
  /** Those of `boxes` for `body`, for one who asks many ways of them. */
  paths: PathQuery = createPaths(new FakeWorld(boxes), boxes, [body]),
): Walked | null {
  const world = new FakeWorld(boxes);
  const way: Waypoint[] = [];
  const count = paths.route(body.radius, from, to, way);
  if (count === 0) return null;
  let length = 0;
  let last: Point = from;
  for (const next of way.slice(0, count)) {
    length += Math.hypot(next.x - last.x, next.z - last.z);
    last = next;
  }
  const stats = { ...WARRIOR, ...body };
  const sim = createSim({
    seed: 1,
    world,
    lights: [],
    rules: RULES,
    characters: [{ ...spawn(stats, from.x, from.z), position: { ...from } }],
  });
  const own = sim.characters[0];
  if (!own) throw new Error('nobody to walk');
  const personality = { ...GOBLINS, decideEvery: 0.2 };
  const view = createView(own, [], personality, RULES, world, createAwareness, paths);
  const route = createRoute();
  const takes = Math.ceil((60 * length) / stats.speed[pace]);
  const limit = 6 * takes + 600;
  let still = 0;
  let stood = 0;
  let fell = false;
  let toward: Waypoint = to;
  const done = (arrived: boolean, ticks: number): Walked => ({
    arrived,
    ticks,
    stood,
    share: ticks / (takes + CORNER / 3),
    fell,
    at: { ...own.position },
    toward: { ...toward },
  });
  // The first tick is a turn of this brain's.
  for (let tick = 12; tick < 12 + limit; tick += 1) {
    view.tick = tick;
    const by = waypointTo(view, route, to, false);
    toward = by ?? to;
    const { x, y, z } = own.position;
    const acrossX = toward.x - x;
    const acrossZ = toward.z - z;
    const far = Math.hypot(acrossX, acrossZ);
    if (!by && far <= 0.1 && withinStep(y, to.y)) return done(true, tick - 12);
    const share = far > 0 ? 1 / far : 0;
    step(sim, [{ kind: 'move', character: 0, x: acrossX * share, z: acrossZ * share, pace }]);
    still = Math.hypot(own.position.x - x, own.position.z - z) < 0.005 ? still + 1 : 0;
    stood = Math.max(stood, still);
    fell ||= y - own.position.y > STEP + 1e-6;
  }
  return done(false, limit);
}
