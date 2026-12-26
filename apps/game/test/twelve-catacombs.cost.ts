// The budget of a tick in the measuring dungeons with a fight in them (decision 6 of
// docs/milestones/m4.md), and in a generated dungeon. It is a check of its own, `check:cost`: coverage makes the same tick some
// four times as dear, so among the unit tests it would measure the coverage and not the game.
import type { Room } from '@mastema/contracts';
import { hashSim, type Sim, simOf, step, TICKS_PER_SECOND } from '@mastema/sim';
import { expect, it } from 'vitest';

import { setupOf } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { createWorld } from '../src/world/world';
import { withBot } from './difficulty/batch';
import { withoutBrains } from './rooms';
import { doorRooms, measuringDungeon } from './tiles';
import { walkTo } from './walker';

/** In microseconds a tick. */
const MOST = 1000;
/** How long a run is timed, in ticks: enough for the goblins to close in and strike. */
const TIMED = 10 * TICKS_PER_SECOND;
/** How many runs are timed. Only the fastest counts: a busy machine slows a run, never speeds it. */
const RUNS = 9;

/**
 * Times a fight in the room with the bot for the player, and holds the mean to the budget. It prints
 * too what the dearest tick of the fastest run cost, and one hash of the run at its end, which the
 * game takes once a second: neither is gated.
 */
async function timeFight(name: string, room: Room): Promise<void> {
  const setup = setupOf(withBot(room), 1);
  const world = await createWorld(setup.boxes);
  try {
    let blows = 0;
    let last: Sim | undefined;
    const run = (): { cost: number; dearest: number } => {
      const sim = simOf(setup, world);
      last = sim;
      let dearest = 0;
      const start = performance.now();
      let before = start;
      while (sim.tick < TIMED) {
        step(sim);
        for (const { kind } of sim.events) if (kind === 'committed') blows += 1;
        const after = performance.now();
        dearest = Math.max(dearest, after - before);
        before = after;
      }
      return { cost: ((before - start) * 1000) / TIMED, dearest };
    };
    // The first run also pays for the compiling of the code.
    run();
    const runs = Array.from({ length: RUNS }, run);
    const [{ cost, dearest } = expect.fail()] = runs.sort((a, b) => a.cost - b.cost);
    const before = performance.now();
    if (last) hashSim(last);
    const hash = performance.now() - before;
    process.stdout.write(
      `\n${name}, a fight: ${cost.toFixed(0)} µs a tick, the dearest tick ${dearest.toFixed(1)} ms, ` +
        `a hash ${hash.toFixed(1)} ms\n`,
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
 * Dungeon 1 with the Warrior and his torch in the middle of its third hall, or on a post of it, in
 * whichever of those places nobody stands: the group there is a skirmisher and an archer.
 */
function inTheThirdHall(): Room {
  const { room, plan } = dungeonOf(1);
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
  if (!free || !him || !torch) throw new Error('Dungeon 1 has a third hall with a free mark');
  return {
    ...room,
    spawns: [{ ...him, position: free }, ...others],
    lights: [{ ...torch, position: { ...free, y: free.y + 1.5 } }, ...lights],
  };
}

it('dungeon 1, a fight in its third hall, costs less than 1,000 µs a tick', async () => {
  await timeFight('dungeon 1, its third hall', inTheThirdHall());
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
