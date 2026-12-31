// How the goblin gets about in the catacomb, among piers, tombs and what has fallen. It is here, and
// not under packages/sim, because a package may not read content/.
import { createPaths, createSim, type Point, type Sim, step, type Waypoint } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as fc from 'fast-check';
import { expect, it } from 'vitest';

import {
  BURNABLES,
  CHARACTERS,
  CONTENT,
  entry,
  PERSONALITIES,
  PIECES,
  ROOMS,
  SKILLS,
} from '../apps/game/src/content';
import { rulesOf } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';

const room = entry(ROOMS, 'catacomb');
const boxes = boxesOf(room, PIECES, BURNABLES);
const world = new FakeWorld(boxes);
const SECOND = 60;
const WALKS = 300;
/** As near to the place as counts as there, in metres. */
const THERE = 0.5;
/** What it may take over the route's length at a walk: half as long again, and 2 s. */
const SLACK = 1.5;
const START = 2;

const goblin = room.spawns.findIndex(({ control }) => control === 'brain');
const warrior = 1 - goblin;
const { radius, height, speed } = entry(CHARACTERS, 'goblin-skirmisher');
const paths = createPaths(world, boxes, [{ radius, height }]);

function duel(from: Point): Sim {
  return createSim({
    seed: 1,
    world,
    boxes,
    lights: [],
    rules: rulesOf(CONTENT),
    characters: room.spawns.map(({ character, control, personality }, index) => ({
      character: entry(CHARACTERS, character),
      skills: entry(CHARACTERS, character).skills.map((id) => entry(SKILLS, id)),
      personality: entry(PERSONALITIES, personality),
      control,
      // The Warrior is far away from the start.
      position: index === goblin ? from : { x: 900, y: 0, z: 900 },
      facing: 0,
    })),
  });
}

/** How long the way is, in metres, or `NaN` when there is none. */
function lengthOf(from: Point, to: Point): number {
  let length = 0;
  let last: Waypoint = from;
  let next: Point = from;
  // A way that is cut short goes on from its last waypoint.
  for (let asked = 0; asked < 4 && (last.x !== to.x || last.z !== to.z); asked += 1) {
    const out: Waypoint[] = [];
    const count = paths.route(radius, next, to, out);
    if (count === 0) return NaN;
    for (const point of out.slice(0, count)) {
      length += Math.hypot(point.x - last.x, point.z - last.z);
      last = point;
    }
    next = { x: last.x, y: 0, z: last.z };
  }
  return length;
}

/** Whether the goblin gets from one place to the other in the time it may take. */
function arrives(from: Point, to: Point): boolean {
  const sim = duel(from);
  const most = ((lengthOf(from, to) / speed.walk) * SLACK + START) * SECOND;
  // It believes that it heard him there, and searches the place.
  const inside = sim as unknown as {
    senses: { now: Record<number, object>; ring: Record<number, object>[] }[];
  };
  while (sim.tick < most) {
    const { now, ring } = inside.senses[goblin] ?? { now: {}, ring: [] };
    for (const known of [now, ...ring]) {
      const heard = { stage: 'searching', sense: 'hearing', tick: sim.tick, place: { ...to } };
      Object.assign(known[warrior] ?? {}, heard);
    }
    step(sim);
    const { x = NaN, z = NaN } = sim.characters[goblin]?.position ?? {};
    if (Math.hypot(x - to.x, z - to.z) <= THERE) return true;
  }
  return false;
}

// The piers of the catacomb stand alone, so steering round what is just ahead arrives here too. This
// holds the room and the following of a way. What only a way can do is in packages/sim/test/brain.
it('the goblin always arrives', async () => {
  const free = fc
    .record({
      x: fc.integer({ min: -960, max: 960 }).map((cm) => cm / 100),
      y: fc.constant(0),
      z: fc.integer({ min: -660, max: 660 }).map((cm) => cm / 100),
    })
    .filter((at) => {
      const hit = { fraction: 0, normalX: 0, normalZ: 0 };
      // Wider than the goblin by 5 cm, for it needs a little room to start.
      return !world.sweep({ radius: radius + 0.05, height }, at, at, hit);
    });
  const walks = await fc.sample(fc.tuple(free, free), { seed: 319, numRuns: WALKS });

  expect(walks.filter(([from, to]) => !arrives(from, to))).toEqual([]);
});
