// How the goblin gets about in the catacomb, among piers, tombs and what has fallen. It is here, and
// not under packages/sim, because a package may not read content/.
import { createSim, type Point, step } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as fc from 'fast-check';
import { expect, it } from 'vitest';

import {
  CHARACTERS,
  COMBAT_RULES,
  entry,
  PERSONALITIES,
  PIECES,
  ROOMS,
  SENSES_RULES,
  SKILLS,
} from '../apps/game/src/content';
import { boxesOf } from '../apps/game/src/world/pieces';

const room = entry(ROOMS, 'catacomb');
const world = new FakeWorld(boxesOf(room, PIECES));
const SECOND = 60;
const WALKS = 300;

const goblin = room.spawns.findIndex(({ control }) => control === 'brain');
const warrior = 1 - goblin;

function duel(from: Point) {
  return createSim({
    seed: 1,
    world,
    lights: [],
    rules: { combat: entry(COMBAT_RULES, 'rules'), senses: entry(SENSES_RULES, 'rules') },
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

/** Whether the goblin gets from one place to the other in 20 s. */
function arrives(from: Point, to: Point): boolean {
  const sim = duel(from);
  // It believes that it heard him there, and searches the place.
  const inside = sim as unknown as {
    senses: { now: Record<number, object>; ring: Record<number, object>[] }[];
  };
  for (let tick = 0; tick < 20 * SECOND; tick += 1) {
    const { now, ring } = inside.senses[goblin] ?? { now: {}, ring: [] };
    for (const known of [now, ...ring]) {
      const heard = { stage: 'searching', sense: 'hearing', tick: sim.tick, place: { ...to } };
      Object.assign(known[warrior] ?? {}, heard);
    }
    step(sim);
    const { x = NaN, z = NaN } = sim.characters[goblin]?.position ?? {};
    if (Math.hypot(x - to.x, z - to.z) <= 0.5) return true;
  }
  return false;
}

// It has no map: it only steers round what is just ahead (docs/design/ai.md). So a place close behind
// something long can be a trap. Mend the room then, for the player would find that place too.
it('gets from any free point of the catacomb to any other', async () => {
  const free = fc
    .record({
      x: fc.integer({ min: -960, max: 960 }).map((cm) => cm / 100),
      y: fc.constant(0),
      z: fc.integer({ min: -660, max: 660 }).map((cm) => cm / 100),
    })
    .filter((at) => {
      const hit = { fraction: 0, normalX: 0, normalZ: 0 };
      // Wider than the goblin by 5 cm, for it needs a little room to start.
      return !world.sweep({ radius: 0.35, height: 1.2 }, at, at, hit);
    });
  const walks = await fc.sample(fc.tuple(free, free), { seed: 319, numRuns: WALKS });

  expect(walks.filter(([from, to]) => !arrives(from, to))).toEqual([]);
});
