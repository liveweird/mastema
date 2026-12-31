// The paths through the real rooms with more than one height, and what they cost there and in the
// measuring dungeon (docs/milestones/m4.md, slice 10). It is here, and not under packages/sim,
// because a package may not read content/.
import type { Room } from '@mastema/contracts';
import { type Body, createPaths, type PathQuery, type Point, type Waypoint } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, entry, PIECES, ROOMS } from '../apps/game/src/content';
import { setupOf } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import { walkedFrom } from '../apps/game/test/standing';
import { measuringDungeon } from '../apps/game/test/tiles';
import { firesOf } from '../packages/sim/src/fires';
import { frameOf } from '../packages/sim/src/paths/grid';
import { layersOf } from '../packages/sim/src/paths/layers';
import { createRng } from '../packages/sim/src/rng';
import { unwalkedLegs } from '../packages/sim/test/paths/on-foot';

const BODIES = Object.values(CHARACTERS);

/** A room as its paths see it, with the place where the player begins. */
function sceneOf(room: Room) {
  const boxes = boxesOf(room, PIECES, BURNABLES);
  const start = room.spawns[0]?.position ?? { x: 0, y: 0, z: 0 };
  return { boxes, fires: firesOf(setupOf(room, 1).lights), start, world: new FakeWorld(boxes) };
}

/**
 * Where the way from one place to another ends, asked again from the last waypoint of one that was
 * cut short, or `null` where there is none.
 */
function endOf(paths: PathQuery, { radius }: Body, from: Point, to: Point): Waypoint | null {
  const out: Waypoint[] = [];
  let at = from;
  for (let asked = 0; asked < 8; asked += 1) {
    const count = paths.route(radius, at, to, out);
    const last = out[count - 1];
    if (count === 0 || !last) return null;
    if (last.x === to.x && last.z === to.z) return { ...last };
    at = { ...last };
  }
  return null;
}

const isAt = (end: Waypoint | null, place: Point): boolean =>
  end !== null && end.x === place.x && end.y === place.y && end.z === place.z;

/** Every second place of the lattice of 10 cm along x and along z. */
const sparse = ({ x, z }: Point): boolean =>
  Math.round(x * 10) % 2 === 0 && Math.round(z * 10) % 2 === 0;

// Routes go there and back alike, so from one place to every other and back is from every place to
// every other.
it.each(['catacomb', 'heights'])(
  'in %s there is a route from every place where a body can stand to every other',
  (id) => {
    const { boxes, fires, start, world } = sceneOf(entry(ROOMS, id));
    const paths = createPaths(world, boxes, BODIES, fires);
    for (const body of BODIES) {
      const places = walkedFrom(world, body, [start]).filter(
        (place) => sparse(place) && !paths.burnsAt(place, body.radius),
      );
      const hub = places[0] ?? start;
      const lost = places.filter(
        (place) =>
          !isAt(endOf(paths, body, hub, place), place) ||
          !isAt(endOf(paths, body, place, hub), hub),
      );

      expect(places.length).toBeGreaterThan(1000);
      expect(lost, body.id).toEqual([]);

      // And a sample of the ways is walked, by the movement's own rule.
      const out: Waypoint[] = [];
      const unwalked = places
        .filter((_, index) => index % 37 === 0)
        .filter((place) => {
          const count = paths.route(body.radius, hub, place, out);
          return unwalkedLegs(world, body, hub, out.slice(0, count)).length > 0;
        });
      expect(unwalked, body.id).toEqual([]);
    }
  },
  120_000,
);

/** The two bodies that are in the measuring dungeon. */
const TWO: readonly Body[] = [entry(CHARACTERS, 'goblin-skirmisher'), entry(CHARACTERS, 'warrior')];
const QUESTIONS = 1000;
/** Each question is timed this often, and the fastest counts: a slower one met other work. */
const TIMES = 3;

it.each([
  { name: 'heights', scene: sceneOf(entry(ROOMS, 'heights')), bodies: BODIES },
  { name: 'the twelve catacombs', scene: sceneOf(measuringDungeon()), bodies: TWO },
])('says how large the grid of $name is and what a question costs', ({ name, scene, bodies }) => {
  const { boxes, fires, world } = scene;
  const built = performance.now();
  const paths = createPaths(world, boxes, bodies, fires);
  const building = performance.now() - built;
  const frame = frameOf(boxes, bodies, fires);
  const { count } = layersOf(frame, boxes);

  const rng = createRng(319);
  const place = (): Point => {
    const x = frame.originX + rng.next() * frame.columns * 0.25;
    const z = frame.originZ + rng.next() * frame.rows * 0.25;
    return { x, y: Math.max(0, world.ground(0, { x, y: 0, z })), z };
  };
  const out: Waypoint[] = [];
  const asked = Array.from({ length: QUESTIONS }, () => [place(), place()] as const);
  const ask = ([from, to]: readonly [Point, Point]): number => {
    const start = performance.now();
    paths.route(bodies[0]?.radius ?? 0, from, to, out);
    return (performance.now() - start) * 1000;
  };
  // Once through unmeasured, so that the code is compiled before the clock runs.
  asked.forEach(ask);
  const times = asked
    .map((pair) => Math.min(...Array.from({ length: TIMES }, () => ask(pair))))
    .sort((a, b) => a - b);
  const share = (part: number) => Math.ceil(times[Math.floor(part * (times.length - 1))] ?? NaN);
  process.stdout.write(
    `\n${name}: ${String(frame.columns * frame.rows)} cells, ${String(count)} nodes, grids for ` +
      `${String(new Set(bodies.map(({ radius }) => radius)).size)} radii built in ` +
      `${String(Math.round(building))} ms, a question: median ${String(share(0.5))} µs, ` +
      `99th ${String(share(0.99))} µs, dearest ${String(share(1))} µs\n`,
  );

  // A timing without a way found would measure nothing.
  expect(times).toHaveLength(QUESTIONS);
});
