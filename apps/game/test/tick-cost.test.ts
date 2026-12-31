// What a tick costs with a crowd in the catacomb, the largest room: it is printed, and it must stay
// a small part of the 16,667 µs of a frame. And where a tick goes in the measuring dungeon, held
// against the duel room. Both are only printed here: `twelve-catacombs.cost.ts` holds the budget of
// the dungeon, without coverage.
import type { Room } from '@mastema/contracts';
import {
  type IWorldQuery,
  type PathQuery,
  type Setup,
  type Sim,
  simOf,
  step,
  TICKS_PER_SECOND,
} from '@mastema/sim';
import { expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { setupOf } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { boxesOf } from '../src/world/pieces';
import { createWorld } from '../src/world/world';
import { fightOut, withBot } from './difficulty/batch';
import { withoutBrains } from './rooms';
import { measuringDungeon } from './tiles';
import { walkTo } from './walker';

/** In microseconds a tick. A busy machine, under coverage, stays far below it. */
const MOST = 1000;
/** Where six more goblins stand, beside the room's own. */
const MORE = [
  [-6, 4],
  [-8.5, 0],
  [-8.5, -4.5],
  [-8.5, 4.5],
  [-4, -4.5],
  [-4, 4.5],
] as const;
/** How many fights are timed. Only the fastest counts: a busy machine slows a fight, never speeds it. */
const FIGHTS = 9;

it('8 in the catacomb cost less than 1,000 µs a tick', async () => {
  const room = entry(ROOMS, 'catacomb');
  const [, goblin] = room.spawns;
  if (!goblin) throw new Error('The catacomb has no goblin');
  const crowd = withBot({
    ...room,
    spawns: [...room.spawns, ...MORE.map(([x, z]) => ({ ...goblin, position: { x, y: 0, z } }))],
  });
  expect(crowd.spawns).toHaveLength(8);

  const world = await createWorld(boxesOf(crowd, PIECES, BURNABLES));
  try {
    // The first fight also pays for the compiling of the code.
    fightOut(crowd, 1, world);
    const costs = Array.from({ length: FIGHTS }, (_, index) => {
      const start = performance.now();
      const { ticks } = fightOut(crowd, index + 2, world);
      return ((performance.now() - start) * 1000) / ticks;
    });
    const cost = Math.min(...costs);
    process.stdout.write(`\n8 in the catacomb: ${cost.toFixed(0)} µs a tick\n`);

    expect(cost).toBeLessThan(MOST);
  } finally {
    world.destroy();
  }
});

/** What a tick asks of its world and of the ways through it. */
const QUESTIONS = ['sweep', 'ray', 'lineOfSight', 'ground', 'route'] as const;
type Count = { count: number; ms: number };

/** `ask`, with each call counted and timed. */
function timed<A extends unknown[], R>(into: Count, ask: (...asked: A) => R) {
  return (...asked: A): R => {
    const start = performance.now();
    const answer = ask(...asked);
    into.ms += performance.now() - start;
    into.count += 1;
    return answer;
  };
}

/** How long a run is timed, in ticks: enough for the goblins to close in, and short under coverage. */
const TIMED = 10 * TICKS_PER_SECOND;

/** How a run is timed: it steps the simulation and calls `seen` after each tick. */
type Run = (sim: Sim, seen: (sim: Sim) => void) => void;

const forTimed: Run = (sim, seen) => {
  while (sim.tick < TIMED) {
    step(sim);
    seen(sim);
  }
};

/**
 * Runs a new simulation of the setup and prints what a tick of it costs, all of it and each kind of
 * question, a tick on average. To time each question adds a little to the whole. A route asks sweeps
 * of its own, which count as both. `seen` is called after each tick.
 */
function printCost(
  what: string,
  setup: Setup,
  world: IWorldQuery,
  seen: (sim: Sim) => void = () => undefined,
  run: Run = forTimed,
): void {
  const tally: Record<(typeof QUESTIONS)[number], Count> = {
    sweep: { count: 0, ms: 0 },
    ray: { count: 0, ms: 0 },
    lineOfSight: { count: 0, ms: 0 },
    ground: { count: 0, ms: 0 },
    route: { count: 0, ms: 0 },
  };
  const sim = simOf(setup, {
    sweep: timed(tally.sweep, world.sweep.bind(world)),
    ray: timed(tally.ray, world.ray.bind(world)),
    lineOfSight: timed(tally.lineOfSight, world.lineOfSight.bind(world)),
    ground: timed(tally.ground, world.ground.bind(world)),
  });
  const { paths } = sim as Sim & { readonly paths: PathQuery };
  paths.route = timed(tally.route, paths.route.bind(paths));
  // To build the grids of the paths asks sweeps too.
  for (const one of Object.values(tally)) Object.assign(one, { count: 0, ms: 0 });

  const start = performance.now();
  run(sim, seen);
  const ticks = sim.tick;
  const whole = ((performance.now() - start) * 1000) / ticks;

  const parts = QUESTIONS.map((name) => {
    const { count, ms } = tally[name];
    const each = count > 0 ? ` of ${((ms * 1000) / count).toFixed(1)} µs` : '';
    return `${name} ${(count / ticks).toFixed(2)}${each}, ${((ms * 1000) / ticks).toFixed(0)} µs`;
  });
  process.stdout.write(`\n${what}: ${whole.toFixed(0)} µs a tick\n  ${parts.join('\n  ')}\n`);
}

/** Where nobody finds the Warrior: far beyond what any sense reaches from the last copy. */
const AWAY = { x: 0, y: 0, z: 90 };

/** The Warrior stands there and nobody commands him. */
function leftOut({ spawns, ...room }: Room): Room {
  return {
    ...room,
    spawns: spawns.map((spawn, id) =>
      id === 0 ? { ...spawn, control: 'player', position: AWAY } : spawn,
    ),
  };
}

it('prints where a tick goes in twelve catacombs, with a fight and without', async () => {
  const dungeon = withBot(measuringDungeon());
  const setup = setupOf(dungeon, 1);
  const before = performance.now();
  const world = await createWorld(setup.boxes);
  const built = performance.now();
  try {
    simOf(setup, world);
    process.stdout.write(
      `\ntwelve catacombs, ${String(setup.boxes.length)} boxes, ` +
        `${String(setup.lights.length)} lights, ${String(setup.characters.length)} characters: ` +
        `Jolt's world in ${(built - before).toFixed(0)} ms, ` +
        `the simulation in ${(performance.now() - built).toFixed(0)} ms\n`,
    );

    let noticed = 0;
    let blows = 0;
    const watch = ({ events }: Sim): void => {
      for (const { kind } of events) {
        if (kind === 'noticed') noticed += 1;
        if (kind === 'committed') blows += 1;
      }
    };
    printCost('12 catacombs, a fight', setup, world, watch);
    expect(blows).toBeGreaterThan(0);

    noticed = 0;
    printCost('12 catacombs, all quiet', setupOf(leftOut(dungeon), 1), world, watch);
    expect(noticed).toBe(0);
  } finally {
    world.destroy();
  }
});

// What a question costs in one room, to hold the dungeon's against.
it('prints where a tick goes in the duel room', async () => {
  const setup = setupOf(withBot(entry(ROOMS, 'duel')), 1);
  const world = await createWorld(setup.boxes);
  try {
    printCost('the duel room', setup, world);
  } finally {
    world.destroy();
  }
});

// The Warrior on his way from the entrance to the exit, past those who stand there with no brain at
// work.
it('prints where a tick goes in dungeon 1', async () => {
  const { room, plan } = dungeonOf(1);
  const exit = plan.marks.find(({ mark }) => mark === 'exit')?.position;
  if (!exit) throw new Error('A dungeon has an exit');
  const setup = setupOf(withoutBrains(room), 1);
  const world = await createWorld(setup.boxes);
  try {
    printCost('dungeon 1', setup, world, undefined, (sim) => {
      expect(walkTo(sim, exit).arrived).toBe(true);
    });
  } finally {
    world.destroy();
  }
});
