// The same seed and commands give the same run in the world that the game plays in.
import { type Command, createSim, hashSim, step } from '@mastema/sim';
import * as fc from 'fast-check';
import { expect, it } from 'vitest';

import { countMeetings, noMeetings, orders, walk } from '../../../packages/sim/test/walks';
import {
  CHARACTERS,
  COMBAT_RULES,
  entry,
  LIGHT_SOURCES,
  PERSONALITIES,
  ROOMS,
  SENSES_RULES,
  SKILLS,
} from '../src/content';
import { createWorld, type World } from '../src/world/world';

const room = entry(ROOMS, 'duel');
const pillars = room.boxes.filter(({ size }) => size.x === 1.2 && size.z === 1.2);

/** Places worth walking to: corners of the room, the pillars and their corners. */
const spots = [
  { x: -9, z: -7 },
  { x: 9, z: 7 },
  { x: -9, z: 7 },
  ...pillars.map(({ centre }) => centre),
  ...pillars.map(({ centre }) => ({ x: centre.x + 0.6, z: centre.z + 0.6 })),
];

function simIn(world: World, seed: number) {
  return createSim({
    seed,
    world,
    lights: room.lights.map(({ source, position, lit }) => ({
      source: entry(LIGHT_SOURCES, source),
      position,
      lit,
    })),
    rules: { combat: entry(COMBAT_RULES, 'rules'), senses: entry(SENSES_RULES, 'rules') },
    characters: room.spawns.map(({ character, control, personality, position, facing }) => ({
      character: entry(CHARACTERS, character),
      skills: entry(CHARACTERS, character).skills.map((id) => entry(SKILLS, id)),
      personality: entry(PERSONALITIES, personality),
      control,
      position,
      facing,
    })),
  });
}

it('the same seed and commands give the same hash at every tick in the duel room', async () => {
  // Two worlds, so that neither run can lean on what the other left behind.
  const [first, second] = await Promise.all([createWorld(room.boxes), createWorld(room.boxes)]);
  const met = noMeetings();

  await fc.assert(
    fc.property(fc.integer({ min: 0, max: 0xffffffff }), orders, (seed, given) => {
      const sim = simIn(first, seed);
      const recorded: (readonly Command[])[] = [];
      const hashes: number[] = [];
      walk(sim, given, spots, ({ commands }) => {
        recorded.push(commands);
        hashes.push(hashSim(sim));
        countMeetings(sim, room.boxes, pillars, met);
      });

      const again = simIn(second, seed);
      const replayed = recorded.map((commands) => {
        step(again, commands);
        return hashSim(again);
      });

      expect(replayed).toEqual(hashes);
    }),
    { seed: 319, numRuns: 15 },
  );
  first.destroy();
  second.destroy();

  console.log(`random walks in the duel room, ticks per character met: ${JSON.stringify(met)}`);
  // Proof that the walks met what they should.
  expect(met.wall).toBeGreaterThan(300);
  expect(met.pillarSide).toBeGreaterThan(500);
  expect(met.pillarCorner).toBeGreaterThan(100);
  expect(met.body).toBeGreaterThan(300);
  // A hash on every one of some 20,000 ticks takes a while, and longer beside other checks.
}, 60_000);
