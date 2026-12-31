// The path grid of the real catacomb, for every size of body that M3 brings into it. It is here, and
// not under packages/sim, because a package may not read content/.
import { type Body, CLEARANCE, createPaths, type Point, type Waypoint } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as fc from 'fast-check';
import { expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, entry, PIECES, ROOMS } from '../apps/game/src/content';
import { boxesOf } from '../apps/game/src/world/pieces';
import { placeKey, walkedFrom } from '../apps/game/test/standing';
import { frameOf, freeCells, middleOf } from '../packages/sim/src/paths/grid';
import { unwalkedLegs, walkedTo } from '../packages/sim/test/paths/on-foot';

const boxes = boxesOf(entry(ROOMS, 'catacomb'), PIECES, BURNABLES);
const world = new FakeWorld(boxes);
const { radius, height } = entry(CHARACTERS, 'goblin-skirmisher');
const GOBLIN: Body = { radius, height };
/** The two that exist, and the orcs of M3 by the sizes in its plan. */
const BODIES: readonly Body[] = [
  GOBLIN,
  entry(CHARACTERS, 'warrior'),
  { radius: 0.45, height: 1.9 },
  { radius: 0.55, height: 2.1 },
];
const PAIRS = 1000;
/** Places with room about them, to ask from. */
const OPEN: readonly Point[] = [
  { x: 0, y: 0, z: 0 },
  { x: -6, y: 0, z: 4 },
  { x: 7, y: 0, z: -4 },
];
/** A body comes near a place when it can stand within this of it, in metres. */
const NEARBY = 1;
/** Each question is timed this often, and the fastest counts: a slower one met other work. */
const TIMES = 3;

const paths = createPaths(world, boxes, BODIES);
const frame = frameOf(boxes, BODIES);
const hit = { fraction: 0, normalX: 0, normalZ: 0 };
const grown = (body: Body): Body => ({
  radius: body.radius + CLEARANCE,
  height: body.height,
});
const floor = (x: number, z: number): Point => ({ x, y: 0, z });

/** A place with the height at which one stands there: on the floor, or on a heap of rubble. */
const stood = ({ x, z }: Point): Point => ({ x, y: world.ground(0, floor(x, z)), z });

/** Where each body gets to on foot, on a lattice of 10 cm. */
const WALKED = new Map(
  BODIES.map((body) => [body, new Set(walkedFrom(world, body, OPEN).map(placeKey))]),
);

/**
 * Whether the body gets to the place: from the lattice of places that it has walked to. So the top of
 * a tomb's plinth is none, where there is room for a body that nobody can get there.
 */
function getsTo(body: Body, to: Point): boolean {
  const near = { x: Math.round(to.x * 10) / 10, y: to.y, z: Math.round(to.z * 10) / 10 };
  return WALKED.get(body)?.has(placeKey(near)) === true && walkedTo(world, body, near, to) === to.y;
}

/** Places of the room where the body can be. */
function free(body: Body) {
  return fc
    .record({
      x: fc.integer({ min: -1000, max: 1000 }).map((cm) => cm / 100),
      z: fc.integer({ min: -700, max: 700 }).map((cm) => cm / 100),
    })
    .map(({ x, z }) => stood(floor(x, z)))
    .filter((at) => stands(body, at) && getsTo(body, at));
}

/** Whether there is a way, and a body walks every leg of it to its end. */
function walkable(body: Body, from: Point, to: Point): boolean {
  const out: Waypoint[] = [];
  const count = paths.route(body.radius, from, to, out);
  const way = out.slice(0, count);
  const last = way.at(-1);
  return unwalkedLegs(world, body, from, way).length === 0 && last?.x === to.x && last.z === to.z;
}

it.each(BODIES)(
  'leads a body of $radius m from any free point of the catacomb to any other',
  async (body) => {
    const pairs = await fc.sample(fc.tuple(free(body), free(body)), { seed: 319, numRuns: PAIRS });

    expect(pairs.filter(([from, to]) => !walkable(body, from, to))).toEqual([]);
  },
);

// The brute's grid has a pocket, a cell that no step leads to: the way still leads there.
it.each(BODIES)('has a way from one cell to every free cell of the floor, at $radius m', (body) => {
  const cells = freeCells(frame, boxes, body);
  const centres = [...cells.keys()]
    .filter((cell) => cells[cell] === 1)
    .map((cell) =>
      floor(
        middleOf(frame.originX, cell % frame.columns),
        middleOf(frame.originZ, Math.floor(cell / frame.columns)),
      ),
    )
    .filter(({ x, z }) => Math.abs(x) <= 10 && Math.abs(z) <= 7);
  const start = centres[0] ?? floor(0, 0);

  expect(centres.length).toBeGreaterThan(1000);
  expect(centres.filter((to) => paths.route(body.radius, start, to, []) === 0)).toEqual([]);
});

const apart = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z));
const stands = (body: Body, at: Point) => !world.sweep(grown(body), at, at, hit);

/** Whether the body can stand at the place, or within `NEARBY` of it. */
function comesNear(body: Body, { x, z }: Point): boolean {
  if (stands(body, floor(x, z))) return true;
  for (let dx = -10; dx <= 10; dx += 1) {
    for (let dz = -10; dz <= 10; dz += 1) {
      const at = floor(x + dx / 10, z + dz / 10);
      if (apart(at, { x, z }) <= NEARBY && stands(body, at)) return true;
    }
  }
  return false;
}

/** Where the Warrior can stand on a lattice over the floor of the room, this many to the metre. */
function warriorsPlaces(perMetre: number): readonly Point[] {
  const across = 20 * perMetre + 1;
  return Array.from({ length: across * (14 * perMetre + 1) }, (_, index) =>
    floor((index % across) / perMetre - 10, Math.floor(index / across) / perMetre - 7),
  ).filter((at) => stands(entry(CHARACTERS, 'warrior'), at));
}
const COARSE = warriorsPlaces(4);
/** Finer, for the places where a larger body cannot stand: there the way must end beside them. */
const FINE = warriorsPlaces(10);

it('leads a brute to a Warrior who stands beside the pocket of its grid', () => {
  const warrior = floor(4.6, -1.32);
  expect(stands(entry(CHARACTERS, 'warrior'), warrior)).toBe(true);

  expect(paths.route(0.55, floor(0, 0), warrior, [])).toBeGreaterThan(0);
});

it.each(BODIES)(
  'leads a body of $radius m from open floor to every place of the Warrior that it comes near',
  (body) => {
    const places = [...COARSE, ...FINE.filter((at) => !stands(body, at))].filter((at) =>
      comesNear(body, at),
    );
    const out: Waypoint[] = [];

    expect(places.length).toBeGreaterThan(1000);
    expect(OPEN.filter((from) => !stands(body, from))).toEqual([]);
    for (const from of OPEN) {
      // The way ends by the place, not merely somewhere.
      const lost = places.filter((to) => {
        const count = paths.route(body.radius, from, to, out);
        const end = out[count - 1];
        return count === 0 || !end || apart(end, to) > NEARBY + body.radius;
      });

      expect(lost).toEqual([]);
    }
  },
);

it('says how large its grid is and what a search costs', async () => {
  const pairs = await fc.sample(fc.tuple(free(GOBLIN), free(GOBLIN)), {
    seed: 7,
    numRuns: PAIRS,
  });
  const out: Waypoint[] = [];
  const ask = ([from, to]: readonly [Point, Point]) => {
    const start = performance.now();
    paths.route(GOBLIN.radius, from, to, out);
    return (performance.now() - start) * 1000;
  };
  // Once through unmeasured, so that the code is compiled before the clock runs.
  pairs.forEach(ask);
  const times = pairs
    .map((pair) => Math.min(...Array.from({ length: TIMES }, () => ask(pair))))
    .sort((a, b) => a - b);
  const share = (part: number) => Math.ceil(times[Math.floor(part * (times.length - 1))] ?? NaN);
  const built = performance.now();
  createPaths(world, boxes, [GOBLIN]);
  const building = performance.now() - built;

  console.log(
    `catacomb: ${String(frame.columns * frame.rows)} cells, a search costs at most ${String(share(1))} µs ` +
      `(median ${String(share(0.5))} µs, 99th ${String(share(0.99))} µs, ${String(boxes.length)} boxes, ` +
      `one grid built in ${building.toFixed(1)} ms)`,
  );
  expect(times).toHaveLength(PAIRS);
});
