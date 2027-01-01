// The budget of a tick in the measuring dungeons with a fight in them (decision 6 of
// docs/milestones/m4.md), and in a generated dungeon: of the mean, and of the dearest tick of a
// fight in a dungeon (slice 21f of docs/milestones/m4-near.md). It is a check of its own,
// `check:cost`: coverage makes the same tick some four times as dear, so among the unit tests it
// would measure the coverage and not the game.
import type { Room } from '@mastema/contracts';
import {
  burnableOf,
  CLEARANCE,
  createAreaAt,
  hashSim,
  type Sim,
  simOf,
  step,
  TICKS_PER_SECOND,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { expect, it } from 'vitest';

import type { RunningSim } from '../../../packages/sim/src/sim';
import { BURNABLES, CHARACTERS, entry, PIECES } from '../src/content';
import { setupOf } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { boxesOf } from '../src/world/pieces';
import { createWorld } from '../src/world/world';
import { putOutStanding, setAllAlight, setDoorsAlight, throwFlasks } from './alight';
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
 * Times the fight in the room for its dearest tick, a checkpoint of the game's recorder with it, and
 * prints what was on that tick. Returns its milliseconds.
 */
async function watchDearest(name: string, room: Room, begin?: (sim: Sim) => void): Promise<number> {
  const { tick, ms, checkpoint, chose, routes, events, hash, blows } = await timeDearest(
    withBot(room),
    { ticks: TIMED, runs: RUNS, ...(begin && { begin }) },
  );
  process.stdout.write(
    `\n${name}, the dearest tick: ${ms.toFixed(1)} ms, ` +
      `tick ${String(tick)}, ${checkpoint ? 'with' : 'without'} a checkpoint, ` +
      `brains that chose: ${String(chose)}, routes asked: ${String(routes)}, ` +
      `events: ${events.join(' ') || 'none'}; a hash ${hash.toFixed(1)} ms\n`,
  );
  expect(blows).toBeGreaterThan(0);
  return ms;
}

it('no tick of a fight in the third hall of dungeon 1 takes 8 ms', async () => {
  const ms = await watchDearest('dungeon 1, its third hall', inTheThirdHall(1));
  expect(ms).toBeLessThan(MOST_FOR_A_TICK);
});

// Its things that burn stand in other halls, burn through most of the run and share three lights.
it('dungeon 1, every pile alight, costs less than 1,000 µs a tick and no tick 8 ms', async () => {
  const room = inTheThirdHall(1);
  expect(room.burnables.length).toBeGreaterThan(1);

  await timeFight('dungeon 1, every pile alight', room, setAllAlight);
  const ms = await watchDearest('dungeon 1, every pile alight', room, setAllAlight);
  expect(ms).toBeLessThan(MOST_FOR_A_TICK);
});

/** The room with two flasks of oil at the Warrior's feet, in place of those of its dungeon. */
function withTwoFlasks(room: Room): Room {
  const [him] = room.spawns;
  if (!him) throw new Error('A dungeon has the player');
  const flask = { item: 'oil-flask', position: { ...him.position }, heldBy: null };
  const others = room.finds.filter(({ item }) => item !== flask.item);
  return { ...room, finds: [...others, flask, { ...flask }] };
}

/** The guards of the hall in which the player stands: in dungeon 1 a skirmisher and an archer. */
function guardsOfHisHall({ areas, spawns: [him, ...others] }: Room) {
  if (!him) throw new Error('A dungeon has the player');
  const areaAt = createAreaAt(areas);
  return others.filter(({ position }) => areaAt(position) === areaAt(him.position));
}

// A pool at the feet of each guard of the fight, beside every pile of the dungeon. The two break
// within what is timed, and burn for 6 s of its 10.
it('dungeon 1, every pile alight and two pools burning, costs less than 1,000 µs a tick and no tick 8 ms', async () => {
  const room = withTwoFlasks(inTheThirdHall(1));
  const feet = guardsOfHisHall(room).map(({ position }) => position);
  expect(feet).toHaveLength(2);
  const begin = (sim: Sim): void => {
    setAllAlight(sim);
    throwFlasks(sim, feet);
  };
  expect(await poolsAfter(room, begin, TICKS_PER_SECOND)).toEqual(['burning', 'burning']);
  const name = 'dungeon 1, every pile alight and two pools burning';

  await timeFight(name, room, begin);
  const ms = await watchDearest(name, room, begin);
  expect(ms).toBeLessThan(MOST_FOR_A_TICK);
});

/** The stages of the pools of a run of the room, `ticks` after it began so. */
async function poolsAfter(room: Room, begin: (sim: Sim) => void, ticks: number): Promise<string[]> {
  const setup = setupOf(withBot(room), 1);
  const world = await createWorld(setup.boxes);
  try {
    const sim = simOf(setup, world);
    begin(sim);
    while (sim.tick < ticks) step(sim);
    return ((sim as RunningSim).burnables?.loose ?? []).map(
      (thing) => burnableOf(sim, thing)?.stage ?? 'none',
    );
  } finally {
    world.destroy();
  }
}

function setAllAndDoorsAlight(sim: Sim): void {
  setAllAlight(sim);
  setDoorsAlight(sim);
}

// Its doors burn through most of what is timed, each with a fire that takes or wants a light.
it('dungeon 1, every pile and every door alight, costs less than 1,000 µs a tick and no tick 8 ms', async () => {
  const room = inTheThirdHall(1);
  expect(room.doorways.some(({ door }) => door === 'shut')).toBe(true);
  const name = 'dungeon 1, every pile and every door alight';

  await timeFight(name, room, setAllAndDoorsAlight);
  const ms = await watchDearest(name, room, setAllAndDoorsAlight);
  expect(ms).toBeLessThan(MOST_FOR_A_TICK);
});

/**
 * The third hall again, its guards put in the flames of its pile, out of which they step as the run
 * begins. Dungeon 12 has a pile of two there.
 */
function inTheFlames(seed: number): Room {
  const room = inTheThirdHall(seed);
  const areaAt = createAreaAt(room.areas);
  const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
  const [him] = room.spawns;
  if (!him) throw new Error('A dungeon has the player');
  const hall = areaAt(him.position);
  const pile = room.burnables.filter(({ position }) => areaAt(position) === hall);
  const taken = [him.position];
  const spawns = room.spawns.map((spawn, id) => {
    if (id === 0 || areaAt(spawn.position) !== hall) return spawn;
    const thing = pile[taken.length % pile.length];
    if (!thing) throw new Error(`Dungeon ${String(seed)} has no pile in its third hall`);
    const { radius, height } = entry(CHARACTERS, spawn.character);
    const { x, y, z } = thing.position;
    // Just clear of the thing, which is within the reach of its flames for every body.
    const position = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8)
      .map((turn) => ({
        x: x + (radius + 0.4) * Math.cos(turn),
        y,
        z: z + (radius + 0.4) * Math.sin(turn),
      }))
      .find(
        (place) =>
          world.ground(0, place) === y &&
          !world.sweep({ radius: radius + CLEARANCE, height }, place, place, {
            fraction: 0,
            normalX: 0,
            normalZ: 0,
          }) &&
          taken.every((other) => Math.hypot(other.x - place.x, other.z - place.z) > 1),
      );
    if (!position) throw new Error('There is no room beside the pile');
    taken.push(position);
    return { ...spawn, position };
  });
  return { ...room, spawns };
}

/** How many stand in flames on the first tick, and how many of those are out of them two seconds on. */
async function stepOut(room: Room): Promise<{ inThem: number; out: number }> {
  const setup = setupOf(withBot(room), 1);
  const world = await createWorld(setup.boxes);
  try {
    const sim = simOf(setup, world);
    const burning = (id: number): boolean => (sim as RunningSim).flames?.last[id] === sim.tick;
    setAllAlight(sim);
    step(sim);
    const inThem = sim.characters.filter(({ id }) => burning(id));
    while (sim.tick < 2 * TICKS_PER_SECOND) step(sim);
    const out = inThem.filter(({ id, dead }) => !dead && !burning(id));
    return { inThem: inThem.length, out: out.length };
  } finally {
    world.destroy();
  }
}

it('guards who step out of a pile’s flames cost less than 1,000 µs a tick, none 8 ms', async () => {
  const room = inTheFlames(12);
  expect(await stepOut(room)).toEqual({ inThem: 2, out: 2 });

  await timeFight('dungeon 12, guards in the flames', room, setAllAlight);
  const ms = await watchDearest('dungeon 12, guards in the flames', room, setAllAlight);
  expect(ms).toBeLessThan(MOST_FOR_A_TICK);
});

/** In this dungeon a skirmisher of the third hall bears a torch, and one of another room. */
const BEARING = 150;

/** Those who began with a torch in the hand, but for the player. */
const bearersOf = ({ lights }: Room): number[] =>
  lights.flatMap(({ carriedBy }) => (carriedBy === null || carriedBy === 0 ? [] : [carriedBy]));

/** Who lights a light again within what is timed, in a run of the room that began so. */
async function kindlersIn(room: Room, begin: (sim: Sim) => void): Promise<number[]> {
  const setup = setupOf(withBot(room), 1);
  const world = await createWorld(setup.boxes);
  try {
    const sim = simOf(setup, world);
    begin(sim);
    const kindlers = new Set<number>();
    while (sim.tick < TIMED) {
      step(sim);
      for (const event of sim.events) if (event.kind === 'kindled') kindlers.add(event.character);
    }
    return [...kindlers];
  } finally {
    world.destroy();
  }
}

function putOutAndSetAlight(sim: Sim): void {
  putOutStanding(sim);
  setAllAlight(sim);
}

// One bearer is in the fight, and the other tends the lights of his room while it goes on.
it.each([
  ['their lights put out', putOutStanding],
  ['their lights put out and every pile alight', putOutAndSetAlight],
])(
  'a dungeon with two bearers, %s, costs less than 1,000 µs a tick and no tick 8 ms',
  async (what, begin) => {
    const room = inTheThirdHall(BEARING);
    const inHisHall = guardsOfHisHall(room).map((guard) => room.spawns.indexOf(guard));
    const [fighter, tender] = bearersOf(room);
    expect(inHisHall).toContain(fighter);
    expect(inHisHall).not.toContain(tender);
    expect(await kindlersIn(room, begin)).toContain(tender);
    const name = `dungeon ${String(BEARING)}, two bearers, ${what}`;

    await timeFight(name, room, begin);
    const ms = await watchDearest(name, room, begin);
    expect(ms).toBeLessThan(MOST_FOR_A_TICK);
  },
);

// Watched, not held: the same fight in two other dungeons.
it.each([12, 47])('prints the dearest tick of a fight in dungeon %i', async (seed) => {
  await watchDearest(`dungeon ${String(seed)}, its third hall`, inTheThirdHall(seed));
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
