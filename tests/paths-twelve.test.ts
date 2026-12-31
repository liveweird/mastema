// The paths in the measuring dungeon, the twelve catacombs: a question pays for what it searches and
// not for the size of the place (docs/milestones/m4.md, decision 4). It is here, and not under
// packages/sim, because a package may not read content/.
import type { Room } from '@mastema/contracts';
import {
  type Body,
  type Box,
  createPaths,
  type PathQuery,
  type Point,
  STEP,
  type Waypoint,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, entry, PIECES, ROOMS } from '../apps/game/src/content';
import { setupOf } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import { measuringDungeon } from '../apps/game/test/tiles';
import { firesOf } from '../packages/sim/src/fires';
import { flatLayers } from '../packages/sim/src/paths/layers';
import { linksOf } from '../packages/sim/src/paths/links';
import { createSearch } from '../packages/sim/src/paths/search';
import { heldPaths } from '../packages/sim/test/reference/compare-paths';
import { createRng } from '../packages/sim/src/rng';

/** The two bodies that are in the measuring dungeon. */
const GOBLIN: Body = entry(CHARACTERS, 'goblin-skirmisher');
const BODIES: readonly Body[] = [GOBLIN, entry(CHARACTERS, 'warrior')];

/** A room as its paths see it. */
function sceneOf(room: Room) {
  return { boxes: boxesOf(room, PIECES, BURNABLES), fires: firesOf(setupOf(room, 1).lights) };
}
const ONE = sceneOf(entry(ROOMS, 'catacomb'));
const TWELVE = sceneOf(measuringDungeon());

const floor = (x: number, z: number): Point => ({ x, y: 0, z });
/** Where one copy of the catacomb lies in the twelve: the sixth, in the middle row. */
const COPY = { x: -11, z: 0 };

const pathsOf = ({ boxes, fires }: typeof ONE): PathQuery =>
  createPaths(new FakeWorld(boxes), boxes, BODIES, fires);

/** Places anywhere on the floor of one catacomb, in boxes and fires too. */
function places(seed: number, count: number): Point[] {
  const rng = createRng(seed);
  return Array.from({ length: count }, () => floor(20 * rng.next() - 10, 14 * rng.next() - 7));
}

/**
 * The boxes without what a body steps onto, such as a heap of rubble, so that all the floor is at
 * one height. With them a way may go over a heap, where the measure knows one floor and no more.
 */
const flat = (boxes: readonly Box[]): Box[] =>
  boxes.filter(({ centre, size }) => {
    const top = centre.y + size.y / 2;
    return top <= 0 || top > STEP;
  });

it.each([
  { name: 'the catacomb', scene: ONE, copy: { x: 0, z: 0 }, count: 2000 },
  { name: 'a copy in the twelve', scene: TWELVE, copy: COPY, count: 1000 },
])('with a flat floor, every route in $name is the route it was', ({ scene, copy, count }) => {
  const paths = heldPaths(flat(scene.boxes), BODIES, scene.fires);
  const all = places(319, 2 * count).map(({ x, z }) => floor(x + copy.x, z + copy.z));
  let ways = 0;
  for (let one = 0; one < count; one += 1) {
    const { radius } = BODIES[one % BODIES.length] ?? GOBLIN;
    const from = all[2 * one] ?? floor(0, 0);
    const to = all[2 * one + 1] ?? floor(0, 0);
    if (paths.route(radius, from, to) > 1) ways += 1;
  }

  expect(ways).toBeGreaterThan(count / 4);
});

/** How many questions are timed at once, and how often. Only the fastest batch counts. */
const BATCH = 100;
const BATCHES = 40;

/** The cost of the question in each of the two, timed in turns, so that other work slows both. */
function costs(from: Point, to: Point): { one: number; twelve: number } {
  const asked = [
    { paths: pathsOf(ONE), from, to, best: Infinity },
    {
      paths: pathsOf(TWELVE),
      from: floor(from.x + COPY.x, from.z + COPY.z),
      to: floor(to.x + COPY.x, to.z + COPY.z),
      best: Infinity,
    },
  ];
  const out: Waypoint[] = [];
  for (let batch = 0; batch < BATCHES; batch += 1) {
    for (const each of asked) {
      let found = 0;
      const start = performance.now();
      for (let question = 0; question < BATCH; question += 1) {
        found += Math.min(1, each.paths.route(GOBLIN.radius, each.from, each.to, out));
      }
      each.best = Math.min(each.best, performance.now() - start);
      // Checked outside the timing, for `expect` is slow and would hide the difference.
      expect(found).toBe(BATCH);
    }
  }
  const [one, twelve] = asked.map(({ best }) => (best * 1000) / BATCH);
  return { one: one ?? NaN, twelve: twelve ?? NaN };
}

it.each([
  { what: 'a way round a tomb', from: floor(-4.2, 0.2), to: floor(-1.8, 0.2) },
  // Nobody can stand at the goal: the way ends at the free cell nearest to it.
  { what: 'a way to a place in a tomb', from: floor(-1.8, 0.2), to: floor(-3, 0.2) },
])('a search in a large grid touches only what it searches: $what', ({ what, from, to }) => {
  const { one, twelve } = costs(from, to);
  process.stdout.write(
    `\n${what}: ${one.toFixed(1)} µs in one catacomb, ${twelve.toFixed(1)} µs in twelve\n`,
  );

  expect(twelve).toBeLessThan(1.5 * one);
});

// The clear of the whole grid cost some 2 µs in the twelve, too little to show beside the sweeps of
// a route. So the search alone, over the cells of a large dungeon: cleared for each question, it
// cost some forty times what it costs in a small grid.
it('a way of one step costs no more in the grid of a large dungeon than in a small one', () => {
  const asked = [32, 512].map((side) => {
    const layers = flatLayers(side, side);
    return {
      search: createSearch(layers),
      links: linksOf(layers, new Uint8Array(side * side).fill(1)),
      cells: new Int32Array(side * side),
      best: Infinity,
    };
  });
  for (let batch = 0; batch < BATCHES; batch += 1) {
    for (const each of asked) {
      let found = 0;
      const start = performance.now();
      for (let question = 0; question < 2 * BATCH; question += 1) {
        found += each.search(each.links, 0, 1, each.cells);
      }
      each.best = Math.min(each.best, performance.now() - start);
      expect(found).toBe(4 * BATCH);
    }
  }
  const [small, large] = asked.map(({ best }) => best);

  expect(large).toBeLessThan(10 * (small ?? NaN));
});

/** Each question is timed this often, and the fastest counts. */
const TIMES = 3;

it('prints the build time and the dearest question in the twelve', () => {
  const world = new FakeWorld(TWELVE.boxes);
  const before = performance.now();
  const paths = createPaths(world, TWELVE.boxes, BODIES, TWELVE.fires);
  const building = performance.now() - before;

  // Each in a copy of its own, from one place of it to another: the copies are closed.
  const all = places(7, 2000);
  const out: Waypoint[] = [];
  const ask = (one: number): number => {
    const x = ((one % 4) - 1.5) * 22;
    const z = ((Math.floor(one / 4) % 3) - 1) * 16;
    const from = all[2 * one] ?? floor(0, 0);
    const to = all[2 * one + 1] ?? floor(0, 0);
    const start = performance.now();
    paths.route(GOBLIN.radius, floor(from.x + x, from.z + z), floor(to.x + x, to.z + z), out);
    return (performance.now() - start) * 1000;
  };
  // Once through unmeasured, so that the code is compiled before the clock runs.
  for (let one = 0; one < 1000; one += 1) ask(one);
  const times = Array.from({ length: 1000 }, (_, one) =>
    Math.min(...Array.from({ length: TIMES }, () => ask(one))),
  ).sort((a, b) => a - b);
  const share = (part: number) => (times[Math.floor(part * (times.length - 1))] ?? NaN).toFixed(0);

  process.stdout.write(
    `\ntwelve catacombs: grids for ${String(BODIES.length)} radii built in ${building.toFixed(0)} ms, ` +
      `a question: median ${share(0.5)} µs, 99th ${share(0.99)} µs, dearest ${share(1)} µs\n`,
  );
  expect(times).toHaveLength(1000);
});
