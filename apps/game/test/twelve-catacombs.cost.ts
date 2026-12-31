// The budget of a tick in the measuring dungeons with a fight in them (decision 6 of
// docs/milestones/m4.md), and in a generated dungeon: of the mean, and of the dearest tick of a
// fight in a dungeon (slice 21f of docs/milestones/m4-near.md). It is a check of its own,
// `check:cost`: coverage makes the same tick some four times as dear, so among the unit tests it
// would measure the coverage and not the game.
import type { Room } from '@mastema/contracts';
import { hashSim, type Sim, simOf, step, TICKS_PER_SECOND } from '@mastema/sim';
import { expect, it } from 'vitest';

import { setupOf } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { createWorld } from '../src/world/world';
import { setAllAlight } from './alight';
import { timeDearest } from './dearest';
import { withBot } from './difficulty/batch';
import { withoutBrains } from './rooms';
import { doorRooms, measuringDungeon } from './tiles';
import { walkTo } from './walker';

/** In microseconds a tick, in the mean. */
const MOST = 1000;
/** In milliseconds, for any one tick of a fight in a dungeon: half of a frame, about. */
const MOST_FOR_A_TICK = 8;
/** How long a run is timed, in ticks: enough for the goblins to close in and strike. */
const TIMED = 10 * TICKS_PER_SECOND;
/** How many runs are timed. Only the fastest counts: a busy machine slows a run, never speeds it. */
const RUNS = 9;

/**
 * Times a fight in the room with the bot for the player, and holds the mean to the budget. It prints
 * too what one hash of the run at its end cost, which the game takes once a second. `begin` does to
 * each run what is to be so from its start.
 */
async function timeFight(name: string, room: Room, begin?: (sim: Sim) => void): Promise<void> {
  const setup = setupOf(withBot(room), 1);
  const world = await createWorld(setup.boxes);
  try {
    let blows = 0;
    let last: Sim | undefined;
    const run = (): number => {
      const sim = simOf(setup, world);
      last = sim;
      begin?.(sim);
      const start = performance.now();
      while (sim.tick < TIMED) {
        step(sim);
        for (const { kind } of sim.events) if (kind === 'committed') blows += 1;
      }
      return ((performance.now() - start) * 1000) / TIMED;
    };
    // The first run also pays for the compiling of the code.
    run();
    const cost = Math.min(...Array.from({ length: RUNS }, run));
    const before = performance.now();
    if (last) hashSim(last);
    const hash = performance.now() - before;
    process.stdout.write(
      `\n${name}, a fight: ${cost.toFixed(0)} µs a tick, a hash ${hash.toFixed(1)} ms\n`,
    );

    expect(blows).toBeGreaterThan(0);
    expect(cost).toBeLessThan(MOST);
  } finally {
    world.destroy();
  }
}

it('twelve catacombs with a fight cost less than 1,000 µs a tick', async () => {
  await timeFight('12 catacombs', measuringDungeon());
});

it('twelve door rooms cost less than 1,000 µs a tick', async () => {
  await timeFight('12 door rooms', doorRooms());
});

/**
 * The dungeon of the seed with the Warrior and his torch in the middle of its third hall, or on a
 * post of it, in whichever of those places nobody stands: in dungeon 1 the group there is a
 * skirmisher and an archer.
 */
function inTheThirdHall(seed: number): Room {
  const { room, plan } = dungeonOf(seed);
  const third = plan.fights.filter(({ placed }) => plan.templates[placed]?.part === 'main')[2];
  const free = plan.marks.find(
    ({ mark, placed, position }) =>
      placed === third?.placed &&
      (mark === 'middle' || mark === 'post') &&
      room.spawns.every(
        (spawn) => spawn.position.x !== position.x || spawn.position.z !== position.z,
      ),
  )?.position;
  const [him, ...others] = room.spawns;
  const [torch, ...lights] = room.lights;
  if (!free || !him || !torch) {
    throw new Error(`Dungeon ${String(seed)} has no third hall with a free mark`);
  }
  return {
    ...room,
    spawns: [{ ...him, position: free }, ...others],
    lights: [{ ...torch, position: { ...free, y: free.y + 1.5 } }, ...lights],
  };
}

it('dungeon 1, a fight in its third hall, costs less than 1,000 µs a tick', async () => {
  await timeFight('dungeon 1, its third hall', inTheThirdHall(1));
});

/**
 * Times the fight in the third hall of the dungeon for its dearest tick, a checkpoint of the game's
 * recorder with it, and prints what was on that tick. Returns its milliseconds.
 */
async function watchDearest(seed: number, begin?: (sim: Sim) => void): Promise<number> {
  const { tick, ms, checkpoint, chose, routes, events, hash, blows } = await timeDearest(
    withBot(inTheThirdHall(seed)),
    { ticks: TIMED, runs: RUNS, ...(begin && { begin }) },
  );
  process.stdout.write(
    `\ndungeon ${String(seed)}, its third hall${begin ? ', every pile alight' : ''}, ` +
      `the dearest tick: ${ms.toFixed(1)} ms, ` +
      `tick ${String(tick)}, ${checkpoint ? 'with' : 'without'} a checkpoint, ` +
      `brains that chose: ${String(chose)}, routes asked: ${String(routes)}, ` +
      `events: ${events.join(' ') || 'none'}; a hash ${hash.toFixed(1)} ms\n`,
  );
  expect(blows).toBeGreaterThan(0);
  return ms;
}

it('no tick of a fight in the third hall of dungeon 1 takes 8 ms', async () => {
  expect(await watchDearest(1)).toBeLessThan(MOST_FOR_A_TICK);
});

// Its things that burn stand in other halls, burn through most of the run and share three lights.
it('dungeon 1, every pile alight, costs less than 1,000 µs a tick and no tick 8 ms', async () => {
  const room = inTheThirdHall(1);
  expect(room.burnables.length).toBeGreaterThan(1);

  await timeFight('dungeon 1, every pile alight', room, setAllAlight);
  expect(await watchDearest(1, setAllAlight)).toBeLessThan(MOST_FOR_A_TICK);
});

// Watched, not held: the same fight in two other dungeons.
it.each([12, 47])('prints the dearest tick of a fight in dungeon %i', async (seed) => {
  await watchDearest(seed);
});

// With its people standing where they are put: the Warrior walks from the start to the exit.
it('dungeon 1 with its people, walked through, costs less than 1,000 µs a tick', async () => {
  const { room, plan } = dungeonOf(1);
  const exit = plan.marks.find(({ mark }) => mark === 'exit')?.position;
  if (!exit) throw new Error('A dungeon has an exit');
  const setup = setupOf(withoutBrains(room), 1);
  const world = await createWorld(setup.boxes);
  try {
    const run = (): number => {
      const sim = simOf(setup, world);
      const start = performance.now();
      expect(walkTo(sim, exit).arrived).toBe(true);
      return ((performance.now() - start) * 1000) / sim.tick;
    };
    // The first run also pays for the compiling of the code.
    run();
    const cost = Math.min(...Array.from({ length: RUNS }, run));
    process.stdout.write(
      `\ndungeon 1 with its people, walked through: ${cost.toFixed(0)} µs a tick\n`,
    );

    expect(cost).toBeLessThan(MOST);
  } finally {
    world.destroy();
  }
});
