// The writer of the run in progress (`src/save/writer.ts`): what it writes and when, what it does at
// the end of a run, and what it does where the store or another page is in the way.
import type { RunFile } from '@mastema/contracts';
import { hashSim } from '@mastema/sim';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, entry, PIECES, ROOMS } from '../src/content';
import { createDuel, type Duel, type DuelOptions } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { replayFile } from '../src/replay-file';
import { createRestart } from '../src/restart';
import { readRunFile, type RunRead } from '../src/save/read';
import { readRecord, recordRun } from '../src/save/record';
import { MOST_TICKS } from '../src/save/run-file';
import { headOfStore, readSavedRun } from '../src/save/stored';
import { createWriter } from '../src/save/writer';
import { type Backing, createStore } from '../src/store/store';
import { worldBoxesOf } from '../src/world/pieces';
import { createWorld, type World } from '../src/world/world';
import { type FakeStorage, fakeStorage } from './fake-storage';
import { withExit, withTreasure } from './rooms';

const DUNGEON = 1;
const BEGAN = '2026-12-28T12:00:00.000Z';

const rooms = {
  dungeon: dungeonOf(DUNGEON).room,
  practice: entry(ROOMS, 'practice'),
};
let worlds: Readonly<Record<keyof typeof rooms, World>>;

beforeAll(async () => {
  worlds = {
    dungeon: await createWorld(worldBoxesOf(rooms.dungeon, PIECES, BURNABLES)),
    practice: await createWorld(worldBoxesOf(rooms.practice, PIECES, BURNABLES)),
  };
});
afterAll(() => {
  worlds.dungeon.destroy();
  worlds.practice.destroy();
});

interface Page {
  /** The place of this page's ids: `a-1`, `a-2`, ... */
  readonly name?: string;
  readonly storage?: Backing;
  readonly room?: keyof typeof rooms;
  readonly adapt?: DuelOptions['adapt'];
}

/** A game and its writer, as a page has them. */
function page({ name = 'a', storage, room = 'dungeon', adapt }: Page = {}) {
  const held = storage ?? fakeStorage();
  const store = createStore(() => held);
  const duel = createDuel({ room: rooms[room], seed: 1, world: worlds[room], adapt });
  const told: boolean[] = [];
  let ids = 0;
  const writer = createWriter({
    duel,
    store,
    dungeon: DUNGEON,
    playerClass: 'warrior',
    build: 'test',
    newId: () => `${name}-${String(++ids)}`,
    now: () => new Date(BEGAN),
    told: (saved) => told.push(saved),
  });
  return { duel, store, writer, told };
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

function saved(store: ReturnType<typeof createStore>): RunRead {
  return readRunFile(readSavedRun(store));
}

/** The saved run, which there must be and which must read. */
function file(store: ReturnType<typeof createStore>): RunFile {
  const read = saved(store);
  if (!read.ok) throw new Error(`The run is refused: ${read.refusal.reason}`);
  return read.file;
}

const runKeys = (storage: FakeStorage): string[] =>
  [...storage.items.keys()].filter((key) => key.startsWith('mastema.run'));

const outcomes = (store: ReturnType<typeof createStore>) =>
  readRecord(store).map(({ id, outcome }) => [id, outcome]);

/** A storage that counts what is written to it. */
function counted(storage = fakeStorage()) {
  const written: string[] = [];
  const backing: FakeStorage = {
    ...storage,
    setItem: (key, value) => {
      written.push(key);
      storage.setItem(key, value);
    },
  };
  return { storage: backing, written };
}

describe('a run as it is written', () => {
  it('is read back and replayed to the same', async () => {
    const { duel, store, writer } = page();

    walk(duel, 1500);
    writer.write();
    walk(duel, 37);
    writer.write();

    const read = saved(store);
    if (!read.ok) throw new Error(`The run is refused: ${read.refusal.reason}`);
    expect(read.file).toMatchObject({ id: 'a-1', began: BEGAN, build: 'test', ticks: 1537 });
    expect(read.file.checkpoints.map(({ tick }) => tick)).toEqual([600, 1200, 1537]);
    expect(read.recording.commands).toStrictEqual(duel.recording().commands);
    expect(await replayFile(read.recording)).toEqual({
      ticks: 1537,
      hash: hashSim(duel.sim),
      differsAt: null,
    });
  });

  it('is written every 2 s of the run, only what is new, the chunk before the head', () => {
    const { storage, written } = counted();
    const { duel } = page({ storage });

    walk(duel, 119);
    expect(written).toEqual([]);
    walk(duel, 1);
    expect(written).toEqual(['mastema.run.0', 'mastema.run']);
    const first = storage.items.get('mastema.run.0');
    walk(duel, 120);

    expect(written).toEqual(['mastema.run.0', 'mastema.run', 'mastema.run.1', 'mastema.run']);
    expect(storage.items.get('mastema.run.0')).toBe(first);
    expect(file(createStore(() => storage)).ticks).toBe(240);
  });

  it('is written at once where that is asked, and not where nothing is new', () => {
    const { storage, written } = counted();
    const { duel, store, writer } = page({ storage });

    writer.write();
    expect(written).toEqual([]);
    walk(duel, 50);
    writer.write();
    writer.write();

    expect(written).toEqual(['mastema.run.0', 'mastema.run']);
    expect(file(store).ticks).toBe(50);
    // The next of the 2 s comes as it would have.
    walk(duel, 69);
    expect(written).toHaveLength(2);
    walk(duel, 1);
    expect(written).toHaveLength(4);
  });

  it('writes a head alone for ticks without a command', () => {
    const { storage, written } = counted();
    const { duel, store } = page({ storage });

    for (let tick = 0; tick < 120; tick++) duel.tick();

    expect(written).toEqual(['mastema.run']);
    expect(file(store)).toMatchObject({ ticks: 120, commands: [] });
  });

  it('reads as the one before it wherever a page is killed', () => {
    const storage = fakeStorage();
    const seen: string[] = [];
    /** The saved run as it would be found if the page were killed now. */
    const look = (): void => {
      const value = readSavedRun(createStore(() => storage));
      if (value === null) return;
      const read = readRunFile(value);
      expect(read.ok).toBe(true);
      if (read.ok) seen.push(`${read.file.id} ${String(read.file.ticks)}`);
    };
    const watched: FakeStorage = {
      ...storage,
      setItem: (key, value) => {
        storage.setItem(key, value);
        look();
      },
      removeItem: (key) => {
        storage.removeItem(key);
        look();
      },
    };

    walk(page({ name: 'a', storage: watched }).duel, 360);
    // Another run takes the save.
    walk(page({ name: 'b', storage: watched }).duel, 240);

    const states = seen.filter((state, place) => state !== seen[place - 1]);
    expect(states).toEqual(['a-1 120', 'a-1 240', 'a-1 360', 'b-1 120', 'b-1 240']);
  });

  it('takes none of the chunks of a longer run before it', () => {
    const storage = fakeStorage();
    walk(page({ name: 'a', storage }).duel, 600);
    // One that a killed page wrote and no head counted.
    storage.items.set('mastema.run.5', storage.items.get('mastema.run.0') ?? '');
    expect(runKeys(storage)).toHaveLength(7);

    const { duel, store } = page({ name: 'b', storage });
    walk(duel, 120);

    expect(runKeys(storage).sort()).toEqual(['mastema.run', 'mastema.run.0']);
    expect(file(store)).toMatchObject({ id: 'b-1', ticks: 120 });
    expect(outcomes(store)).toEqual([['a-1', 'givenUp']]);
  });
});

/** The player with 1 of health, so that the dummy of the practice room soon ends the run. */
const frail: DuelOptions['adapt'] = (setup) => ({
  ...setup,
  characters: setup.characters.map((spawn, id) =>
    id === 0 ? { ...spawn, character: { ...spawn.character, health: 1 } } : spawn,
  ),
});

describe('the treasure of a run', () => {
  it('is saved and recorded with the worth of what was taken', async () => {
    const room = withTreasure(entry(ROOMS, 'practice'), 1, 250);
    const world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
    const duel = createDuel({ room, seed: 1, world });
    const storage = fakeStorage();
    const store = createStore(() => storage);
    const writer = createWriter({
      duel,
      store,
      dungeon: DUNGEON,
      playerClass: 'warrior',
      build: 'test',
      newId: () => 'a-1',
      now: () => new Date(BEGAN),
      told: () => undefined,
    });

    duel.play([{ kind: 'interact', character: 0 }]);
    for (let tick = 0; tick < 60; tick++) duel.tick();
    writer.write();
    world.destroy();

    expect(headOfStore(store)).toMatchObject({ taken: 1, treasures: 2, worth: 250 });
    duel.abandon();
    expect(readRecord(store)).toMatchObject([{ taken: 1, treasures: 2, worth: 250 }]);
  });
});

describe('the end of a run', () => {
  it('removes the save and records the death on the very tick of it, and writes no more', () => {
    const { storage, written } = counted();
    const { duel, store, writer } = page({ storage, room: 'practice', adapt: frail });
    let atTheEnd: unknown = 'not yet';
    let hadBeenSaved = false;
    duel.listen({
      ticked: () => {
        hadBeenSaved ||= runKeys(storage).length > 0 && !duel.ending;
        if (duel.ending && atTheEnd === 'not yet') atTheEnd = runKeys(storage);
      },
    });

    while (!duel.ending && duel.sim.tick < 3000) duel.tick();
    const { length } = written;
    for (let tick = 0; tick < 300; tick++) duel.tick();
    writer.write();

    expect(hadBeenSaved).toBe(true);
    expect(atTheEnd).toEqual([]);
    expect(written).toHaveLength(length);
    expect(runKeys(storage)).toEqual([]);
    expect(readRecord(store)).toEqual([
      {
        id: 'a-1',
        playerClass: 'warrior',
        dungeon: DUNGEON,
        outcome: 'died',
        taken: 0,
        treasures: 0,
        worth: 0,
        ticks: duel.ending?.at,
        began: BEGAN,
      },
    ]);
  });

  it('records an escape', async () => {
    const room = withExit(entry(ROOMS, 'practice'));
    const world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
    const duel = createDuel({ room, seed: 1, world });
    const storage = fakeStorage();
    const store = createStore(() => storage);
    createWriter({
      duel,
      store,
      dungeon: DUNGEON,
      playerClass: 'warrior',
      build: 'test',
      newId: () => 'a-1',
      now: () => new Date(BEGAN),
      told: () => undefined,
    });

    duel.play([{ kind: 'interact', character: 0 }]);
    while (!duel.ending && duel.sim.tick < 200) duel.tick();
    world.destroy();

    expect(outcomes(store)).toEqual([['a-1', 'escaped']]);
  });

  it('is a run given up by R, and the next one is saved under another id', () => {
    const { duel, store } = page();
    const restart = createRestart({
      duel,
      anyTime: true,
      newSeed: () => 9,
      showSeed: () => undefined,
      refused: () => undefined,
    });
    walk(duel, 150);

    restart('same');

    expect(saved(store).ok).toBe(false);
    expect(readRecord(store)).toMatchObject([{ id: 'a-1', outcome: 'givenUp', ticks: 150 }]);
    walk(duel, 120);
    expect(file(store)).toMatchObject({ id: 'a-2', ticks: 120 });
  });

  it('is a run given up by N, which is written no more while the other page loads', () => {
    const { storage, written } = counted();
    const { duel, store, writer } = page({ storage });
    const restart = createRestart({
      duel,
      anyTime: true,
      newSeed: () => 9,
      showSeed: () => undefined,
      refused: () => undefined,
      elsewhere: () => undefined,
    });
    walk(duel, 150);

    restart('new');
    const { length } = written;
    walk(duel, 300);
    writer.write();

    expect(written).toHaveLength(length);
    expect(runKeys(storage)).toEqual([]);
    expect(outcomes(store)).toEqual([['a-1', 'givenUp']]);
  });

  it('counts for nothing where not one tick was played', () => {
    const { duel, store } = page();

    duel.restart();
    duel.abandon();

    expect(readRecord(store)).toEqual([]);
  });

  it('keeps a run that is only left, as for the title', () => {
    const { duel, store, writer } = page();

    walk(duel, 60);
    writer.write();

    expect(file(store).id).toBe('a-1');
    expect(readRecord(store)).toEqual([]);
  });
});

describe('a run that the record knows as ended', () => {
  const ended = {
    id: 'a-1',
    playerClass: 'warrior',
    dungeon: DUNGEON,
    outcome: 'died',
    taken: 0,
    treasures: 2,
    ticks: 90,
    began: BEGAN,
  } as const;

  it('is not written', () => {
    const { storage, written } = counted();
    recordRun(
      createStore(() => storage),
      ended,
    );
    written.length = 0;
    const { duel, writer, told } = page({ storage });

    walk(duel, 300);
    writer.write();

    expect(written).toEqual([]);
    expect(told).toEqual([false]);
  });

  it('loses its save where another page has ended it meanwhile', () => {
    const storage = fakeStorage();
    const { duel, store, told } = page({ storage });
    walk(duel, 120);
    recordRun(store, ended);

    walk(duel, 120);

    expect(runKeys(storage)).toEqual([]);
    expect(told).toEqual([false]);
  });
});

describe('two tabs, each with a run', () => {
  it('gives the save to the one begun later, and the other stops', () => {
    const storage = fakeStorage();
    const first = page({ name: 'a', storage });
    walk(first.duel, 120);
    const second = page({ name: 'b', storage });
    walk(second.duel, 120);

    walk(first.duel, 300);
    first.writer.write();

    expect(first.told).toEqual([false]);
    expect(second.told).toEqual([]);
    expect(file(second.store)).toMatchObject({ id: 'b-1', ticks: 120 });
    expect(outcomes(second.store)).toEqual([['a-1', 'givenUp']]);

    // Its end is no matter to the other's save, and it has ended already.
    first.duel.restart();
    expect(file(second.store).id).toBe('b-1');
    expect(outcomes(second.store)).toEqual([['a-1', 'givenUp']]);
    // What it begins now is the later run.
    expect(first.told).toEqual([false, true]);
    walk(first.duel, 120);
    walk(second.duel, 120);
    expect(file(second.store).id).toBe('a-2');
    expect(second.told).toEqual([false]);
  });

  // Two tabs may hold one run once it can be taken up again: the id alone does not tell them apart.
  it('stops one that finds the head not as it left it, though it names the same run', () => {
    const storage = fakeStorage();
    const { duel, store, told } = page({ storage });
    walk(duel, 120);
    const other = JSON.stringify({
      ...JSON.parse(storage.items.get('mastema.run') ?? ''),
      ticks: 7,
    });
    storage.items.set('mastema.run', other);

    walk(duel, 120);

    expect(told).toEqual([false]);
    expect(storage.items.get('mastema.run')).toBe(other);
    expect(readRecord(store)).toEqual([]);
  });
});

/** A storage with room for so many characters, keys and texts together. */
function small(size: number) {
  const storage = fakeStorage();
  const tried: string[] = [];
  const backing: FakeStorage = {
    ...storage,
    setItem: (key, value) => {
      tried.push(key);
      const others = [...storage.items].reduce(
        (sum, [name, text]) => (name === key ? sum : sum + name.length + text.length),
        0,
      );
      if (others + key.length + value.length > size) throw new Error('The storage is full');
      storage.setItem(key, value);
    },
  };
  return { storage: backing, tried };
}

describe('a store without room or without permission', () => {
  it('that fills up stops the writer, and keeps the save as it was', () => {
    const { storage, tried } = small(10_000);
    const { duel, store, writer, told } = page({ storage });

    walk(duel, 1200);
    const attempts = tried.length;
    walk(duel, 240);
    writer.write();

    expect(told).toEqual([false]);
    expect(tried).toHaveLength(attempts);
    const { ticks } = file(store);
    expect(ticks).toBeGreaterThan(0);
    expect(ticks).toBeLessThan(1200);

    // The end still removes the save, and there is room for the record again.
    duel.restart();
    expect(runKeys(storage)).toEqual([]);
    expect(outcomes(store)).toEqual([['a-1', 'givenUp']]);
  });

  it('that may not be used leaves the game to go on', () => {
    const refuse = (): never => {
      throw new Error('refused');
    };
    const { duel, told } = page({
      storage: { getItem: refuse, setItem: refuse, removeItem: refuse },
    });

    walk(duel, 300);
    duel.restart();
    walk(duel, 30);

    expect(duel.sim.tick).toBe(30);
    expect(told).toEqual([false, true]);
  });

  it('is told of a run past the hour, whose save stays at what it was', () => {
    const { duel, store, writer, told } = page();
    walk(duel, 120);

    // An hour of ticks would take a minute: only the writer reads the number here.
    (duel.sim as { tick: number }).tick = MOST_TICKS + 1;
    writer.write();

    expect(told).toEqual([false]);
    expect(file(store).ticks).toBe(120);
  });

  it('does not save a run whose first ticks the writer has not heard', () => {
    const storage = fakeStorage();
    const store = createStore(() => storage);
    const duel = createDuel({ room: rooms.dungeon, seed: 1, world: worlds.dungeon });
    duel.tick();
    const told: boolean[] = [];
    createWriter({
      duel,
      store,
      dungeon: DUNGEON,
      playerClass: 'warrior',
      build: 'test',
      newId: () => 'a-1',
      now: () => new Date(BEGAN),
      told: (kept) => told.push(kept),
    });

    walk(duel, 240);

    expect(told).toEqual([false]);
    expect(runKeys(storage)).toEqual([]);
  });
});

// The panel changes the numbers of content/ as the game runs. A run holds its own copy of those it
// began with, and its file the fingerprint of that copy.
describe('a run that the debug panel changes', () => {
  /** Changes the Warrior's health while `play` runs, as the panel would. */
  function changed(play: () => void): void {
    const warrior = entry(CHARACTERS, 'warrior') as { health: number };
    const { health } = warrior;
    warrior.health = health + 1;
    try {
      play();
    } finally {
      warrior.health = health;
    }
  }

  it('is still that of the content it began with while it goes on', async () => {
    const { duel, store, writer } = page();
    walk(duel, 120);

    changed(() => {
      walk(duel, 240);
      writer.write();
    });

    const read = saved(store);
    if (!read.ok) throw new Error(`The run is refused: ${read.refusal.reason}`);
    expect(await replayFile(read.recording)).toMatchObject({ differsAt: null });
  });

  it('begun anew with changed content, says so: it is refused once the content is back', () => {
    const { duel, store, writer } = page();
    walk(duel, 120);

    changed(() => {
      duel.restart();
      walk(duel, 120);
      writer.write();
      // With that content it is a good file.
      expect(file(store).id).toBe('a-2');
    });

    expect(saved(store)).toEqual({ ok: false, refusal: { reason: 'content' } });
  });
});
