// A saved run taken up again: replayed unseen (`src/save/catch-up.ts`), written on by the same
// writer's rules, and refused where it cannot be. What the title and the addresses make of it is in
// `resume.test.ts`.
import type { Room } from '@mastema/contracts';
import {
  arrowFlame,
  arrowsIn,
  burnableOf,
  doorOf,
  flaskOf,
  hashSim,
  hasLitArrow,
  vitalsOf,
} from '@mastema/sim';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { RunningSim } from '../../../packages/sim/src/sim';
import { CLASSES } from '../src/classes';
import { BURNABLES, entry, PIECES } from '../src/content';
import { createDuel, type Duel } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { takeUp } from '../src/page/resume';
import { replayFile } from '../src/replay-file';
import { readRunFile } from '../src/save/read';
import { readRecord, recordRun } from '../src/save/record';
import { findSavedRun, type SavedRun, type TakenRun } from '../src/save/saved';
import { readSavedRun } from '../src/save/stored';
import { createWriter } from '../src/save/writer';
import { createStore, type Store } from '../src/store/store';
import { worldBoxesOf } from '../src/world/pieces';
import { createWorld, type World } from '../src/world/world';
import { type FakeStorage, fakeStorage } from './fake-storage';
import { walking } from './walker';

const DUNGEON = 1;
const BEGAN = '2026-12-28T12:00:00.000Z';
const { room } = dungeonOf(DUNGEON);

let world: World;
beforeAll(async () => {
  world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
});
afterAll(() => {
  world.destroy();
});

/** The dungeon that a page plays: its number, its room and the world of its boxes. */
interface Played {
  readonly dungeon: number;
  readonly room: Room;
  readonly world: World;
  /** The Warrior, unless another is named. */
  readonly playerClass?: string;
}
const usual = (): Played => ({ dungeon: DUNGEON, room, world });

/** A game and its writer, as a page has them, with a run that is taken up where one is given. */
function page(storage: FakeStorage, taken?: TakenRun, of: Played = usual()) {
  const store = createStore(() => storage);
  const duel = createDuel({ room: of.room, seed: of.dungeon, world: of.world });
  let ids = 0;
  const writer = createWriter({
    duel,
    store,
    dungeon: of.dungeon,
    playerClass: of.playerClass ?? 'warrior',
    build: 'test',
    newId: () => `run-${String(++ids)}`,
    now: () => new Date(BEGAN),
    told: () => undefined,
    taken,
  });
  return { duel, store, writer };
}

/** Walks a small round, turning, and swings now and then, for so many ticks. */
function walk(duel: Duel, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    const turn = Math.floor(duel.sim.tick / 90) % 4;
    const x = [1, 0, -1, 0][turn] ?? 0;
    const z = [0, 1, 0, -1][turn] ?? 0;
    duel.play([
      { kind: 'move', character: 0, x, z, pace: 'walk' },
      { kind: 'aim', character: 0, x: duel.sim.tick / 100, z: -x },
    ]);
    if (duel.sim.tick % 250 === 7) duel.play([{ kind: 'use', character: 0, skill: 'cleave' }]);
    duel.tick();
  }
}

function runOf(saved: SavedRun | null): TakenRun {
  if (saved?.kind !== 'run') throw new Error(`There is no run to take up: ${String(saved?.kind)}`);
  return saved;
}

/** A clock that goes 10 ms at each look, so that a part of the catching up is a few ticks. */
function slowClock(): () => number {
  let now = 0;
  return () => (now += 10);
}

/** Takes the run up on a page that has not run a tick, as the game does. */
async function caughtUp(
  storage: FakeStorage,
  between: (at: ReturnType<typeof page>) => void = () => undefined,
  of: Played = usual(),
) {
  const taken = runOf(findSavedRun(createStore(() => storage)));
  const at = page(storage, taken, of);
  const told: string[] = [];
  const ok = await takeUp(at.duel, taken, {
    store: at.store,
    progress: (text) => told.push(text),
    now: slowClock(),
    breathe: () => {
      between(at);
      return Promise.resolve();
    },
  });
  return { ...at, ok, told };
}

const texts = (storage: FakeStorage) => [...storage.items];

describe('a run that is taken up again', () => {
  it('is where it was, and goes on as one that was never left, interrupted twice', async () => {
    const never = createDuel({ room, seed: DUNGEON, world });
    const hashes: number[] = [];
    for (const ticks of [1337, 977, 500]) {
      walk(never, ticks);
      hashes.push(hashSim(never.sim));
    }

    const storage = fakeStorage();
    const first = page(storage);
    walk(first.duel, 1337);
    first.writer.write();
    const second = await caughtUp(storage);
    expect(second.ok).toBe(true);
    expect(second.duel.sim.tick).toBe(1337);
    expect(hashSim(second.duel.sim)).toBe(hashes[0]);
    walk(second.duel, 977);
    second.writer.write();
    const third = await caughtUp(storage);
    expect(hashSim(third.duel.sim)).toBe(hashes[1]);
    walk(third.duel, 500);
    third.writer.write();

    expect(hashSim(third.duel.sim)).toBe(hashes[2]);
    const read = readRunFile(readSavedRun(third.store));
    if (!read.ok) throw new Error(`The run is refused: ${read.refusal.reason}`);
    expect(read.file).toMatchObject({ id: 'run-1', began: BEGAN, ticks: 2814 });
    expect(read.file.checkpoints.map(({ tick }) => tick)).toEqual([600, 1200, 1800, 2400, 2814]);
    expect(read.recording.commands).toStrictEqual(never.recording().commands);
    expect(await replayFile(read.recording)).toEqual({
      ticks: 2814,
      hash: hashes[2],
      differsAt: null,
    });
    expect(readRecord(third.store)).toEqual([]);
  });

  it('takes only the checkpoints that the save has, and then one each second again', async () => {
    const storage = fakeStorage();
    const first = page(storage);
    walk(first.duel, 1337);
    first.writer.write();

    const { duel } = await caughtUp(storage);
    walk(duel, 100);

    const { checkpoints } = duel.recording();
    expect(checkpoints.map(({ tick }) => tick)).toEqual([600, 1200, 1337, 1380, 1437]);
  });

  it('writes nothing until it has caught up, so that a page closed on the way leaves it', async () => {
    const storage = fakeStorage();
    const first = page(storage);
    walk(first.duel, 700);
    first.writer.write();
    const before = texts(storage);
    const seen: unknown[] = [];

    const { told } = await caughtUp(storage, ({ writer }) => {
      // As a page that is closed writes what it has.
      writer.write();
      seen.push(texts(storage));
    });

    expect(seen.length).toBeGreaterThan(3);
    for (const state of seen) expect(state).toEqual(before);
    expect(texts(storage)).toEqual(before);
    expect(told[0]).toBe('Taking up your run, 0 %');
    expect(told.length).toBe(seen.length + 1);
    const shares = told.map((text) => Number(/(\d+) %/.exec(text)?.[1]));
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
    expect(Math.max(...shares)).toBeLessThanOrEqual(100);
  });

  it('tells what listens to it that it is where it was', async () => {
    const storage = fakeStorage();
    const first = page(storage);
    walk(first.duel, 90);
    first.writer.write();
    const taken = runOf(findSavedRun(first.store));
    const { duel, store } = page(storage, taken);
    const heard: string[] = [];
    duel.listen({ takenUp: (sim) => heard.push(`taken up at ${String(sim.tick)}`) });

    await takeUp(duel, taken, { store, progress: () => undefined, now: () => 0 });

    expect(heard).toEqual(['taken up at 90']);
  });

  it('is given no command by the keys or the hook while it is run again', async () => {
    const storage = fakeStorage();
    const first = page(storage);
    walk(first.duel, 200);
    first.writer.write();
    const taken = runOf(findSavedRun(first.store));
    let asked = 0;
    const duel = createDuel({
      room,
      seed: DUNGEON,
      world,
      input: {
        commands: () => {
          asked += 1;
          return [{ kind: 'move', character: 0, x: -1, z: 0, pace: 'run' }];
        },
        reset: () => undefined,
      },
    });
    duel.play([{ kind: 'dodge', character: 0 }]);

    const ok = await takeUp(duel, taken, {
      store: first.store,
      progress: () => undefined,
      now: () => 0,
    });

    expect(ok).toBe(true);
    expect(asked).toBe(0);
    expect(hashSim(duel.sim)).toBe(hashSim(first.duel.sim));
  });
});

/** A saved run of 700 ticks, and its head as an object. */
function savedRun() {
  const storage = fakeStorage();
  const at = page(storage);
  walk(at.duel, 700);
  at.writer.write();
  const head = JSON.parse(storage.items.get('mastema.run') ?? '') as Record<string, unknown>;
  const put = (changed: Record<string, unknown>): void => {
    storage.items.set('mastema.run', JSON.stringify({ ...head, ...changed }));
  };
  return { ...at, storage, head, put };
}

const FACTS = { playerClass: 'warrior', dungeon: DUNGEON };

const refusedFor = (store: Store) => {
  const saved = findSavedRun(store);
  return saved?.kind === 'refused'
    ? { reason: saved.refusal.reason, facts: saved.facts, ticks: saved.ticks }
    : saved?.kind;
};

describe('a run that is saved while a pile burns', () => {
  /** In this dungeon a pile of a barrel and a crate stands some steps from the start. */
  const SEED = 87;
  const theirs = dungeonOf(SEED).room;
  const barrel = theirs.burnables.find(({ position }) => position.x === -10.5);
  let ground: World;
  beforeAll(async () => {
    ground = await createWorld(worldBoxesOf(theirs, PIECES, BURNABLES));
  });
  afterAll(() => {
    ground.destroy();
  });
  const there = () => ({ dungeon: SEED, room: theirs, world: ground });

  const run = (duel: Duel, ticks: number): void => {
    for (let i = 0; i < ticks; i++) duel.tick();
  };

  /** He walks to the barrel, sets it alight by hand and steps back. The crate catches by its heat. */
  function light(duel: Duel): void {
    if (!barrel) throw new Error('The dungeon has a barrel there');
    const { x, y, z } = barrel.position;
    const way = walking(duel.sim, { x: x + 1.2, y, z });
    for (let next = way.next(); !next.done; next = way.next()) {
      duel.play(next.value);
      duel.tick();
    }
    duel.play([{ kind: 'aim', character: 0, x, z }]);
    run(duel, 20);
    duel.play([{ kind: 'interact', character: 0 }]);
    run(duel, 80);
    duel.play([{ kind: 'move', character: 0, x: 1, z: 0.3, pace: 'walk' }]);
    run(duel, 25);
    duel.play([{ kind: 'move', character: 0, x: 0, z: 0, pace: 'walk' }]);
  }

  /** Those of the things of the pile, which stand within a step of each other. */
  const stages = ({ sim }: Duel) =>
    theirs.burnables.flatMap(({ position }, thing) =>
      position.x === barrel?.position.x ? [burnableOf(sim, thing)?.stage] : [],
    );

  it('is taken up to the same hash, and burns out as one that was never left', async () => {
    const never = createDuel({ room: theirs, seed: SEED, world: ground });
    light(never);
    run(never, 150);
    const saved = hashSim(never.sim);
    expect(stages(never)).toEqual(['burning', 'burning']);
    run(never, 750);
    expect(stages(never)).toEqual(['burnt', 'burnt']);

    const storage = fakeStorage();
    const first = page(storage, undefined, there());
    light(first.duel);
    run(first.duel, 150);
    expect(first.duel.sim.characters[0]?.dead).toBe(false);
    first.writer.write();
    const second = await caughtUp(storage, undefined, there());

    expect(second.ok).toBe(true);
    expect(hashSim(second.duel.sim)).toBe(saved);
    expect(stages(second.duel)).toEqual(['burning', 'burning']);
    run(second.duel, 750);
    expect(hashSim(second.duel.sim)).toBe(hashSim(never.sim));
  });
});

describe('a run that is saved while a flask of oil flies, and while its pool burns', () => {
  /** In this dungeon a flask lies in a side room 7 m from the start. */
  const SEED = 138;
  const theirs = dungeonOf(SEED).room;
  const flask = theirs.finds.find(
    ({ item, position }) => item === 'oil-flask' && position.x === -32.5,
  );
  let ground: World;
  beforeAll(async () => {
    ground = await createWorld(worldBoxesOf(theirs, PIECES, BURNABLES));
  });
  afterAll(() => {
    ground.destroy();
  });
  const there = () => ({ dungeon: SEED, room: theirs, world: ground });
  /** By then the flask is in the air, for 0.7 s after it left his hand. */
  const FLYING = 20;
  /** By then it has broken, and its pool burns for seconds more. */
  const BURNING = 150;
  /** By then the pool is burnt out. */
  const OVER = 600;

  const run = (duel: Duel, ticks: number): void => {
    for (let i = 0; i < ticks; i++) duel.tick();
  };

  /** He walks to the flask, takes it, and with his torch lit throws it back the way that he came. */
  function throwIt(duel: Duel): void {
    const [him] = theirs.spawns;
    if (!flask || !him) throw new Error('The dungeon has a flask and the player');
    const { x, z } = flask.position;
    const way = walking(duel.sim, flask.position);
    for (let next = way.next(); !next.done; next = way.next()) {
      duel.play(next.value);
      duel.tick();
    }
    duel.play([{ kind: 'aim', character: 0, x, z }]);
    duel.play([{ kind: 'interact', character: 0 }]);
    run(duel, 60);
    duel.play([{ kind: 'aim', character: 0, x: him.position.x, z: him.position.z }]);
    duel.play([{ kind: 'use', character: 0, skill: 'oil-flask' }]);
    run(duel, 1);
  }

  /** What the first flask thrown is doing, and its pool once it has one. */
  const oil = ({ sim }: Duel) => {
    const thrown = flaskOf(sim, 0);
    if (!thrown) return 'none';
    return thrown.flying ? 'flying' : burnableOf(sim, thrown.thing)?.stage;
  };

  it.each([
    ['while it flies', FLYING, 'flying'],
    ['while its pool burns', BURNING, 'burning'],
  ])('is taken up to the same hash %s, and goes on as one never left', async (_, at, then) => {
    const never = createDuel({ room: theirs, seed: SEED, world: ground });
    throwIt(never);
    run(never, at);
    const saved = hashSim(never.sim);
    expect(oil(never)).toBe(then);
    run(never, OVER - at);
    expect(oil(never)).toBe('burnt');

    const storage = fakeStorage();
    const first = page(storage, undefined, there());
    throwIt(first.duel);
    run(first.duel, at);
    expect(first.duel.sim.characters[0]?.dead).toBe(false);
    first.writer.write();
    const second = await caughtUp(storage, undefined, there());

    expect(second.ok).toBe(true);
    expect(hashSim(second.duel.sim)).toBe(saved);
    expect(oil(second.duel)).toBe(then);
    run(second.duel, OVER - at);
    expect(hashSim(second.duel.sim)).toBe(hashSim(never.sim));
  });
});

describe('a run that is saved while a door burns, and after one has burnt through', () => {
  /** In this dungeon a shut door stands 5 m from where he begins, and no enemy near. */
  const SEED = 3;
  const DOOR = 1;
  const theirs = dungeonOf(SEED).room;
  let ground: World;
  beforeAll(async () => {
    ground = await createWorld(worldBoxesOf(theirs, PIECES, BURNABLES));
  });
  afterAll(() => {
    ground.destroy();
  });
  const there = () => ({ dungeon: SEED, room: theirs, world: ground });

  const state = ({ sim }: Duel) => doorOf(sim, DOOR) ?? expect.fail();
  const stage = (duel: Duel) => burnableOf(duel.sim, state(duel).thing)?.stage;

  const run = (duel: Duel, ticks: number): void => {
    for (let i = 0; i < ticks; i++) duel.tick();
  };

  /** He walks before the door, holds his torch to it with his guard up and steps back. */
  function light(duel: Duel): void {
    const { centre, size } = theirs.doorways[DOOR] ?? expect.fail();
    const from = theirs.spawns[0]?.position ?? expect.fail();
    const thin = size.x < size.z ? 'x' : 'z';
    const side = Math.sign(from[thin] - centre[thin]);
    const before = { x: centre.x, y: from.y, z: centre.z };
    before[thin] += side * 1.5;
    const way = walking(duel.sim, before);
    for (let next = way.next(); !next.done; next = way.next()) {
      duel.play(next.value);
      duel.tick();
    }
    duel.play([{ kind: 'aim', character: 0, x: centre.x, z: centre.z }]);
    run(duel, 20);
    duel.play([{ kind: 'guard', character: 0, up: true }]);
    run(duel, 20);
    duel.play([{ kind: 'interact', character: 0 }]);
    run(duel, 70);
    const back = { x: 0, z: 0 };
    back[thin] = side;
    duel.play([
      { kind: 'guard', character: 0, up: false },
      { kind: 'move', character: 0, ...back, pace: 'walk' },
    ]);
    run(duel, 30);
    duel.play([{ kind: 'move', character: 0, x: 0, z: 0, pace: 'walk' }]);
  }

  it.each([
    ['while it burns', 100, 'burning'],
    ['once it has burnt through', 1000, 'burnt'],
  ])('is taken up to the same hash %s, and goes on alike', async (_, ticks, then) => {
    const never = createDuel({ room: theirs, seed: SEED, world: ground });
    light(never);
    run(never, ticks);
    const saved = hashSim(never.sim);
    expect(stage(never)).toBe(then);

    const storage = fakeStorage();
    const first = page(storage, undefined, there());
    light(first.duel);
    run(first.duel, ticks);
    expect(first.duel.sim.characters[0]?.dead).toBe(false);
    first.writer.write();
    const second = await caughtUp(storage, undefined, there());

    expect(second.ok).toBe(true);
    expect(hashSim(second.duel.sim)).toBe(saved);
    expect(state(second.duel)).toEqual(state(never));
    run(never, 900);
    run(second.duel, 900);
    expect(stage(second.duel)).toBe('burnt');
    expect(state(second.duel).shut).toBe(false);
    expect(hashSim(second.duel.sim)).toBe(hashSim(never.sim));
  });
});

describe('a run that is saved with an arrow that burns', () => {
  /** The dungeon of the pile, with the Hunter. */
  const SEED = 87;
  const theirs = dungeonOf(SEED, entry(CLASSES, 'hunter')).room;
  const barrel = theirs.burnables.find(({ position }) => position.x === -10.5);
  let ground: World;
  beforeAll(async () => {
    ground = await createWorld(worldBoxesOf(theirs, PIECES, BURNABLES));
  });
  afterAll(() => {
    ground.destroy();
  });
  const there = () => ({ dungeon: SEED, room: theirs, world: ground, playerClass: 'hunter' });

  const run = (duel: Duel, ticks: number): void => {
    for (let i = 0; i < ticks; i++) duel.tick();
  };

  /**
   * He walks to the barrel, sets it alight by hand, lets his torch fall and lights an arrow at the
   * flames.
   */
  function light(duel: Duel): void {
    if (!barrel) throw new Error('The dungeon has a barrel there');
    const { x, y, z } = barrel.position;
    const way = walking(duel.sim, { x: x + 1.2, y, z });
    for (let next = way.next(); !next.done; next = way.next()) {
      duel.play(next.value);
      duel.tick();
    }
    const atIt = { kind: 'aim', character: 0, x, z } as const;
    const reach = { kind: 'interact', character: 0 } as const;
    duel.play([atIt]);
    run(duel, 20);
    duel.play([reach]);
    run(duel, 80);
    duel.play([{ kind: 'drop', character: 0 }]);
    run(duel, 70);
    duel.play([atIt, reach]);
    run(duel, 60);
  }

  /** He looses it at the barrel, in whose side it then burns. */
  function loose(duel: Duel): void {
    if (!barrel) throw new Error('The dungeon has a barrel there');
    const { x, z } = barrel.position;
    duel.play([
      { kind: 'aim', character: 0, x, z },
      { kind: 'use', character: 0, skill: 'quick-shot' },
    ]);
    run(duel, 70);
  }

  const lit = ({ sim }: Duel): boolean => hasLitArrow(sim, 0);
  const burning = ({ sim }: Duel): number =>
    arrowsIn(sim).filter((_, place) => arrowFlame(sim, place) > 0).length;

  /** Saved after `before`, taken up, and then as one that was never left, through `after`. */
  async function goesOn(
    before: (duel: Duel) => void,
    after: (duel: Duel) => void,
    held: (duel: Duel) => unknown,
    expected: unknown,
  ): Promise<void> {
    const never = createDuel({ room: theirs, seed: SEED, world: ground });
    before(never);
    const saved = hashSim(never.sim);
    expect(held(never)).toBe(expected);
    after(never);

    const storage = fakeStorage();
    const first = page(storage, undefined, there());
    before(first.duel);
    first.writer.write();
    const second = await caughtUp(storage, undefined, there());

    expect(second.ok).toBe(true);
    expect(hashSim(second.duel.sim)).toBe(saved);
    expect(held(second.duel)).toBe(expected);
    after(second.duel);
    expect(hashSim(second.duel.sim)).toBe(hashSim(never.sim));
  }

  it('is taken up to the same hash while it is lit, and it flies as it would have', async () => {
    await goesOn(light, loose, lit, true);
  });

  it('is taken up to the same hash while one burns in a barrel', async () => {
    await goesOn(
      (duel) => {
        light(duel);
        loose(duel);
      },
      (duel) => {
        run(duel, 600);
      },
      burning,
      1,
    );
  });
});

describe('a run that is saved after a thing was put out', () => {
  /** The dungeon of the pile, with the Rogue. */
  const SEED = 87;
  const theirs = dungeonOf(SEED, entry(CLASSES, 'rogue')).room;
  const thing = theirs.burnables.findIndex(({ position }) => position.x === -10.5);
  let ground: World;
  beforeAll(async () => {
    ground = await createWorld(worldBoxesOf(theirs, PIECES, BURNABLES));
  });
  afterAll(() => {
    ground.destroy();
  });
  const there = () => ({ dungeon: SEED, room: theirs, world: ground, playerClass: 'rogue' });

  const run = (duel: Duel, ticks: number): void => {
    for (let i = 0; i < ticks; i++) duel.tick();
  };
  const state = ({ sim }: Duel) => burnableOf(sim, thing) ?? expect.fail();

  /** He walks to the barrel, sets it alight by hand and snuffs it before the crate catches. */
  function snuff(duel: Duel): void {
    const { x, y, z } = theirs.burnables[thing]?.position ?? expect.fail();
    const way = walking(duel.sim, { x: x + 1.2, y, z });
    for (let next = way.next(); !next.done; next = way.next()) {
      duel.play(next.value);
      duel.tick();
    }
    duel.play([{ kind: 'aim', character: 0, x, z }]);
    run(duel, 20);
    duel.play([{ kind: 'interact', character: 0 }]);
    run(duel, 100);
    duel.play([{ kind: 'use', character: 0, skill: 'snuff' }]);
    run(duel, 30);
  }

  it('is taken up to the same hash, and goes on as one that was never left', async () => {
    const never = createDuel({ room: theirs, seed: SEED, world: ground });
    snuff(never);
    const saved = hashSim(never.sim);
    expect(state(never)).toMatchObject({ stage: 'whole' });
    expect(state(never).burned).toBeGreaterThan(0);

    const storage = fakeStorage();
    const first = page(storage, undefined, there());
    snuff(first.duel);
    first.writer.write();
    const second = await caughtUp(storage, undefined, there());

    expect(second.ok).toBe(true);
    expect(hashSim(second.duel.sim)).toBe(saved);
    expect(state(second.duel)).toEqual(state(never));
    run(never, 600);
    run(second.duel, 600);
    expect(hashSim(second.duel.sim)).toBe(hashSim(never.sim));
  });
});

describe('a run that is saved while a bearer walks to a light that he has seen dark', () => {
  /** In this dungeon a goblin who holds a torch faces a lit brazier, and no other guard is on the way. */
  const SEED = 466;
  const BEARER = 5;
  const BRAZIER = 6;
  const theirs = dungeonOf(SEED, entry(CLASSES, 'rogue')).room;
  let ground: World;
  beforeAll(async () => {
    ground = await createWorld(worldBoxesOf(theirs, PIECES, BURNABLES));
  });
  afterAll(() => {
    ground.destroy();
  });
  const there = () => ({ dungeon: SEED, room: theirs, world: ground, playerClass: 'rogue' });

  const run = (duel: Duel, ticks: number): void => {
    for (let i = 0; i < ticks; i++) duel.tick();
  };

  /**
   * The Rogue lets his torch fall, which would give him away, sneaks up unseen behind the goblin,
   * snuffs the brazier and waits while he sets off to light it.
   */
  function snuff(duel: Duel): void {
    duel.play([{ kind: 'drop', character: 0 }]);
    duel.tick();
    const way = walking(duel.sim, { x: 13.5, y: 6, z: -7 }, () => 'sneak');
    for (let next = way.next(); !next.done; next = way.next()) {
      duel.play(next.value);
      duel.tick();
    }
    const { x, z } = theirs.lights[BRAZIER]?.position ?? expect.fail();
    duel.play([{ kind: 'aim', character: 0, x, z }]);
    run(duel, 20);
    duel.play([{ kind: 'use', character: 0, skill: 'snuff' }]);
    run(duel, 70);
  }

  /** Whether the brazier burns, and how far the goblin has gone from where he began. */
  const state = ({ sim }: Duel) => {
    const post = theirs.spawns[BEARER]?.position ?? expect.fail();
    const { position } = sim.characters[BEARER] ?? expect.fail();
    return {
      lit: sim.lights[BRAZIER]?.lit,
      gone: Math.hypot(position.x - post.x, position.z - post.z),
    };
  };

  it('is taken up to the same hash, and he lights it as in one that was never left', async () => {
    const never = createDuel({ room: theirs, seed: SEED, world: ground });
    snuff(never);
    const saved = hashSim(never.sim);
    expect(state(never).lit).toBe(false);
    expect(state(never).gone).toBeGreaterThan(0.5);
    run(never, 600);
    expect(state(never).lit).toBe(true);

    const storage = fakeStorage();
    const first = page(storage, undefined, there());
    snuff(first.duel);
    first.writer.write();
    const second = await caughtUp(storage, undefined, there());

    expect(second.ok).toBe(true);
    expect(hashSim(second.duel.sim)).toBe(saved);
    expect(state(second.duel).lit).toBe(false);
    run(second.duel, 600);
    expect(state(second.duel).lit).toBe(true);
    expect(hashSim(second.duel.sim)).toBe(hashSim(never.sim));
  });
});

describe('a run that is saved while a pile burns that a bearer’s torch lit', () => {
  /** In this dungeon a goblin who holds a torch stands where it falls beside a thing of a pile. */
  const SEED = 101;
  const BEARER = 7;
  const THING = 0;
  const theirs = dungeonOf(SEED).room;
  let ground: World;
  beforeAll(async () => {
    ground = await createWorld(worldBoxesOf(theirs, PIECES, BURNABLES));
  });
  afterAll(() => {
    ground.destroy();
  });
  const there = () => ({ dungeon: SEED, room: theirs, world: ground });

  const state = ({ sim }: Duel) => burnableOf(sim, THING) ?? expect.fail();
  const litBy = ({ sim }: Duel) => (sim as RunningSim).burnables?.by[THING];

  /** The Warrior walks into the goblin's room and stands until the pile burns, and a second more. */
  function draw(duel: Duel): void {
    const way = walking(duel.sim, { x: 37, y: 0, z: 18 });
    for (let next = way.next(); !next.done && state(duel).stage === 'whole'; next = way.next()) {
      duel.play(next.value);
      duel.tick();
    }
    duel.play([{ kind: 'move', character: 0, x: 0, z: 0, pace: 'walk' }]);
    for (let i = 0; i < 120 && state(duel).stage === 'whole'; i++) duel.tick();
    for (let i = 0; i < 60; i++) duel.tick();
  }

  it('is taken up to the same hash, and goes on as one that was never left', async () => {
    const never = createDuel({ room: theirs, seed: SEED, world: ground });
    draw(never);
    const saved = hashSim(never.sim);
    expect(state(never).stage).toBe('burning');
    expect(litBy(never)).toBe(BEARER);
    expect(vitalsOf(never.sim, 0).health).toBeGreaterThan(0);

    const storage = fakeStorage();
    const first = page(storage, undefined, there());
    draw(first.duel);
    first.writer.write();
    const second = await caughtUp(storage, undefined, there());

    expect(second.ok).toBe(true);
    expect(hashSim(second.duel.sim)).toBe(saved);
    expect(state(second.duel)).toEqual(state(never));
    for (let i = 0; i < 600; i++) {
      never.tick();
      second.duel.tick();
    }
    expect(hashSim(second.duel.sim)).toBe(hashSim(never.sim));
  });
});

describe('a saved run that cannot be taken up', () => {
  it.each([
    ['format', { format: 2 }],
    ['rules', { rulesVersion: 1 }],
    ['generator', { generatorVersion: 1 }],
    ['content', { fingerprint: 1 }],
    ['unreadable', { id: '' }],
  ])('says so: %s', (reason, changed) => {
    const { store, put } = savedRun();

    put(changed);

    expect(refusedFor(store)).toEqual({ reason, facts: FACTS, ticks: 700 });
  });

  it('is refused for the rules of version 0.1, and the record of ended runs stays', () => {
    const { store, put } = savedRun();
    const ended = {
      id: 'a-0',
      playerClass: 'rogue',
      dungeon: DUNGEON,
      outcome: 'died',
      taken: 1,
      treasures: 3,
      ticks: 900,
      began: '2026-12-27T12:00:00.000Z',
    } as const;
    recordRun(store, ended);

    put({ rulesVersion: 35 });

    expect(refusedFor(store)).toEqual({ reason: 'rules', facts: FACTS, ticks: 700 });
    expect(readRecord(store)).toEqual([ended]);
  });

  it('is unreadable without a chunk, and still tells whose it is', () => {
    const { store, storage } = savedRun();

    storage.items.delete('mastema.run.0');

    expect(refusedFor(store)).toEqual({ reason: 'unreadable', facts: FACTS, ticks: 700 });
  });

  it.each<[string, string]>([
    ['a head that is no JSON', '{'],
    ['a head of nothing', '{}'],
    ['a class that there is not', '{"playerClass":"cook","dungeon":1}'],
    ['a dungeon that is no number', '{"playerClass":"warrior","dungeon":"one"}'],
  ])('tells nothing of %s', (_what, text) => {
    const storage = fakeStorage({ 'mastema.run': text });

    expect(refusedFor(createStore(() => storage))).toMatchObject({
      reason: expect.any(String) as string,
      facts: null,
    });
  });

  it('is found on the way where a checkpoint differs, is marked and keeps its commands', async () => {
    const { storage, head, put } = savedRun();
    const checkpoints = head['checkpoints'] as { tick: number; hash: number }[];
    put({ checkpoints: checkpoints.map((at) => (at.tick === 600 ? { tick: 600, hash: 1 } : at)) });
    const chunk = storage.items.get('mastema.run.0');

    const { ok, store, duel, writer } = await caughtUp(storage);
    writer.write();

    expect(ok).toBe(false);
    expect(duel.sim.tick).toBe(600);
    expect(storage.items.get('mastema.run.0')).toBe(chunk);
    expect(findSavedRun(store)).toMatchObject({
      kind: 'refused',
      refusal: { reason: 'checkpoint', differsAt: 600 },
      facts: FACTS,
      ticks: 700,
    });
    expect(readRecord(store)).toEqual([]);
  });

  it('is found on the way where the last tick differs', async () => {
    const { storage, head, put } = savedRun();
    const checkpoints = head['checkpoints'] as { tick: number; hash: number }[];
    put({ checkpoints: checkpoints.map((at) => (at.tick === 700 ? { tick: 700, hash: 1 } : at)) });

    const { ok, store } = await caughtUp(storage);

    expect(ok).toBe(false);
    expect(findSavedRun(store)).toMatchObject({ refusal: { differsAt: 700 } });
  });

  it('does not mark the run that another page has saved meanwhile', async () => {
    const { storage, head, put } = savedRun();
    put({ checkpoints: [{ tick: 700, hash: 1 }] });
    const other = JSON.stringify({ ...head, id: 'other' });

    await caughtUp(storage, () => storage.items.set('mastema.run', other));

    expect(storage.items.get('mastema.run')).toBe(other);
  });
});

describe('a run that cannot be run again for a fault of the game', () => {
  it('fails, and leaves the save as it is', async () => {
    const { storage } = savedRun();
    const before = texts(storage);
    const taken = runOf(findSavedRun(createStore(() => storage)));
    const { duel, store, writer } = page(storage, taken);
    duel.listen({
      ticked: (sim) => {
        if (sim.tick === 300) throw new Error('A listener is broken');
      },
    });

    const failed = takeUp(duel, taken, {
      store,
      progress: () => undefined,
      breathe: () => Promise.resolve(),
    });
    await expect(failed).rejects.toThrow('A listener is broken');
    writer.write();

    expect(texts(storage)).toEqual(before);
  });
});

describe('a saved run that the record knows as ended', () => {
  it('is none, and what is left of it goes', () => {
    const { store, storage } = savedRun();
    recordRun(store, {
      id: 'run-1',
      ...FACTS,
      outcome: 'died',
      taken: 0,
      treasures: 0,
      ticks: 700,
      began: BEGAN,
    });

    expect(findSavedRun(store)).toBeNull();
    expect([...storage.items.keys()]).toEqual(['mastema.record']);
  });
});

describe('no saved run', () => {
  it('is none', () => {
    const storage = fakeStorage();
    expect(findSavedRun(createStore(() => storage))).toBeNull();
  });
});
