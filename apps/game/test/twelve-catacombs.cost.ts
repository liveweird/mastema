// The budget of a tick in the measuring dungeons with a fight in them (decision 6 of
// docs/milestones/m4.md). It is a check of its own, `check:cost`: coverage makes the same tick some
// four times as dear, so among the unit tests it would measure the coverage and not the game.
import type { Room } from '@mastema/contracts';
import { simOf, step, TICKS_PER_SECOND } from '@mastema/sim';
import { expect, it } from 'vitest';

import { setupOf } from '../src/duel';
import { createWorld } from '../src/world/world';
import { withBot } from './difficulty/batch';
import { doorRooms, measuringDungeon } from './tiles';

/** In microseconds a tick. */
const MOST = 1000;
/** How long a run is timed, in ticks: enough for the goblins to close in and strike. */
const TIMED = 10 * TICKS_PER_SECOND;
/** How many runs are timed. Only the fastest counts: a busy machine slows a run, never speeds it. */
const RUNS = 9;

/** Times a fight in the room with the bot for the player, and holds it to the budget. */
async function timeFight(name: string, room: Room): Promise<void> {
  const setup = setupOf(withBot(room), 1);
  const world = await createWorld(setup.boxes);
  try {
    let blows = 0;
    const run = (): number => {
      const sim = simOf(setup, world);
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
    process.stdout.write(`\n${name}, a fight: ${cost.toFixed(0)} µs a tick\n`);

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
