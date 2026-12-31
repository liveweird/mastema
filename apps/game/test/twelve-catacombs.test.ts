// The measuring dungeon: twelve catacombs side by side, by which M4 mends what a tick costs. Its run
// is held to the hashes that are kept beside this test, so that what makes it faster cannot make it
// differ (docs/milestones/m4.md, decision 45).
import { RULES_VERSION } from '@mastema/sim';
import { Ajv } from 'ajv';
import { expect, it } from 'vitest';

import roomSchema from '../../../contracts/schemas/room.schema.json';
import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { boxesOf } from '../src/world/pieces';
import { demandNewRun, faultOf, keptRun } from './difficulty/kept';
import { doorRooms, measuringDungeon, runDungeon, tiled } from './tiles';

it('a tiled room keeps each doorway between the areas of its own copy', () => {
  const room = entry(ROOMS, 'doors');
  const two = tiled(room, 2, 1);

  expect(two.areas).toHaveLength(2 * room.areas.length);
  expect(two.doorways.map(({ between }) => between)).toEqual([
    [0, 1],
    [0, 1],
    [2, 3],
    [2, 3],
  ]);
  // Each doorway lies where its copy does: 11 m to either side of where the room has it.
  for (const [place, { centre, size, between, door }] of two.doorways.entries()) {
    const copy = Math.floor(place / room.doorways.length);
    const given = room.doorways[place % room.doorways.length];
    expect({ size, door }).toEqual({ size: given?.size, door: given?.door });
    expect(centre.x).toBeCloseTo((given?.centre.x ?? 0) + (copy === 0 ? -11 : 11), 9);
    for (const side of between) {
      expect(Math.abs((two.areas[side]?.centre.x ?? 0) - centre.x)).toBeLessThan(5);
    }
  }
});

it('twelve door rooms are one room of 25 characters and 12 shut doors that holds its schema', () => {
  const rooms = doorRooms();
  const validate = new Ajv().compile(roomSchema);

  expect(validate(rooms), JSON.stringify(validate.errors?.[0])).toBe(true);
  expect(rooms.spawns).toHaveLength(25);
  expect(rooms.doorways.filter(({ door }) => door === 'shut')).toHaveLength(12);
});

it('twelve catacombs are one room of 25 characters that holds its schema', () => {
  const dungeon = measuringDungeon();
  const validate = new Ajv().compile(roomSchema);

  expect(validate(dungeon), JSON.stringify(validate.errors?.[0])).toBe(true);
  expect(boxesOf(dungeon, PIECES, BURNABLES)).toHaveLength(
    12 * boxesOf(entry(ROOMS, 'catacomb'), PIECES, BURNABLES).length,
  );
  expect(dungeon.lights).toHaveLength(240);
  expect(dungeon.spawns.map(({ control }) => control)).toEqual([
    'player',
    ...Array.from({ length: 24 }, () => 'brain'),
  ]);
  // The one torch in a hand is the Warrior's. Those of the other copies stay where they were.
  expect(dungeon.lights.filter(({ carriedBy }) => carriedBy !== null)).toEqual([
    expect.objectContaining({ carriedBy: 0, mount: 'hand' }),
  ]);
  // No two start in one place.
  const places = dungeon.spawns.map(
    ({ position }) => `${String(position.x)},${String(position.z)}`,
  );
  expect(new Set(places).size).toBe(25);
});

it('the twelve catacombs run to the hashes that are kept', async () => {
  const run = await runDungeon();

  expect(run.checkpoints.map(({ tick }) => tick)).toEqual(
    Array.from({ length: 30 }, (_, second) => (second + 1) * 60),
  );
  expect(faultOf(keptRun(), run)).toBeNull();
  // Some 20 s under coverage while the sweep looks at all 2,544 boxes, and more on a CI machine.
}, 180_000);

/** What is kept, as a run that came out just the same. */
function same() {
  const kept = keptRun();
  if (!kept) throw new Error('Nothing is kept: run `make fights-update`');
  return kept;
}

it('a kept file of another version says: run make fights-update', () => {
  const run = same();
  const older = { ...run, rulesVersion: RULES_VERSION - 1 };

  expect(faultOf(older, run)).toMatch(
    new RegExp(`version ${String(RULES_VERSION - 1)} of the rules.*run \`make fights-update\``),
  );
  expect(faultOf(null, run)).toMatch(/run `make fights-update`/);
  expect(faultOf({ ...run, setup: 'other' }, run)).toMatch(
    /another setup.*run `make fights-update`/,
  );
  expect(faultOf(run, run)).toBeNull();
  // And it is written again without a word.
  expect(() => {
    demandNewRun(older, run);
    demandNewRun(null, run);
    demandNewRun({ ...run, setup: 'other', checkpoints: [] }, run);
    demandNewRun(run, run);
  }).not.toThrow();
});

it('a run that differs while rules version and setup are the same is refused', () => {
  const run = same();
  const [first, second, ...rest] = run.checkpoints;
  if (!first || !second) throw new Error('There are no checkpoints');
  const changed = {
    ...run,
    checkpoints: [first, { ...second, hash: second.hash + 1 }, ...rest],
  };

  expect(() => {
    demandNewRun(changed, run);
  }).toThrow(/twelve-catacombs\.json runs differently from tick 120 on.*raise RULES_VERSION/);
  expect(faultOf(changed, run)).toMatch(/from tick 120 on.*raise RULES_VERSION/);
  // A file that holds fewer of them does not hold the run either.
  expect(faultOf({ ...run, checkpoints: run.checkpoints.slice(0, -1) }, run)).toMatch(
    /from tick 1800 on/,
  );
});
