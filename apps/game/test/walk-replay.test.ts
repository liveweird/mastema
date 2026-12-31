// The same seed and commands give the same run in the world that the game plays in.
import { type Command, describeBrain, hashSim, step } from '@mastema/sim';
import * as fc from 'fast-check';
import { expect, it } from 'vitest';

import { countMeetings, noMeetings, orders, walk } from '../../../packages/sim/test/walks';
import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { createFight } from '../src/duel';
import { boxesOf } from '../src/world/pieces';
import { createWorld, type World } from '../src/world/world';
import { withoutBrains } from './rooms';

const room = entry(ROOMS, 'duel');
const pillars = boxesOf(room, PIECES, BURNABLES).filter(
  ({ size }) => size.x === 1.2 && size.z === 1.2,
);

/** Places worth walking to: corners of the room, the pillars and their corners. */
const spots = [
  { x: -9, z: -7 },
  { x: 9, z: 7 },
  { x: -9, z: 7 },
  ...pillars.map(({ centre }) => centre),
  ...pillars.map(({ centre }) => ({ x: centre.x + 0.6, z: centre.z + 0.6 })),
];

/** Nobody thinks, for a goblin that fights would soon end the walk. */
const simIn = (world: World, seed: number) => createFight(withoutBrains(room), seed, world);

it('the same seed and commands give the same hash at every tick in the duel room', async () => {
  // Two worlds, so that neither run can lean on what the other left behind.
  const [first, second] = await Promise.all([
    createWorld(boxesOf(room, PIECES, BURNABLES)),
    createWorld(boxesOf(room, PIECES, BURNABLES)),
  ]);
  const met = noMeetings();

  await fc.assert(
    fc.property(fc.integer({ min: 0, max: 0xffffffff }), orders, (seed, given) => {
      const sim = simIn(first, seed);
      const recorded: (readonly Command[])[] = [];
      const hashes: number[] = [];
      walk(sim, given, spots, ({ commands }) => {
        recorded.push(commands);
        hashes.push(hashSim(sim));
        countMeetings(sim, boxesOf(room, PIECES, BURNABLES), pillars, met);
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

it('the same seed and commands give the same hash at every tick against a goblin that thinks', async () => {
  const [first, second] = await Promise.all([
    createWorld(boxesOf(room, PIECES, BURNABLES)),
    createWorld(boxesOf(room, PIECES, BURNABLES)),
  ]);
  let chosen = 0;

  await fc.assert(
    fc.property(fc.integer({ min: 0, max: 0xffffffff }), orders, (seed, given) => {
      const sim = createFight(room, seed, first);
      const goblin = room.spawns.findIndex(({ control }) => control === 'brain');
      const recorded: (readonly Command[])[] = [];
      const hashes: number[] = [];
      // Some orders are for the goblin. They hold for one tick, and then its brain has it back.
      walk(sim, given, spots, ({ commands }) => {
        recorded.push(commands);
        hashes.push(hashSim(sim));
        if (describeBrain(sim, goblin).decision?.chosenAt === sim.tick) chosen += 1;
      });

      const again = createFight(room, seed, second);
      const replayed = recorded.map((commands) => {
        step(again, commands);
        return hashSim(again);
      });

      expect(replayed).toEqual(hashes);
    }),
    { seed: 319, numRuns: 5 },
  );
  first.destroy();
  second.destroy();
  // Proof that it did think.
  expect(chosen).toBeGreaterThan(50);
}, 60_000);
