// What is kept of a run's level and what the pages make of it: the save, the record and the export
// say it only where it is not Normal, and a run without it reads as Normal.
import type { RunFile } from '@mastema/contracts';
import { carriedOf, hashSim } from '@mastema/sim';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { BURNABLES, entry, LEVELS, PIECES, POTION, ROOMS } from '../src/content';
import { createDuel, type DuelOptions } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import type { LevelName } from '../src/level';
import { readOptions } from '../src/options';
import { offerOf } from '../src/page/offer';
import { openingOf, takeUp } from '../src/page/resume';
import { linesOf, savedLineOf } from '../src/page/run-lines';
import { runAddress } from '../src/page/start';
import { createRestart, withDungeon } from '../src/restart';
import { exportOf, readExport } from '../src/save/export-file';
import { importInto } from '../src/save/import';
import { readRunFile } from '../src/save/read';
import { readRecord } from '../src/save/record';
import { findSavedRun } from '../src/save/saved';
import { giveUpSavedRun, readSavedRun } from '../src/save/stored';
import { createWriter } from '../src/save/writer';
import { createStore, type Store } from '../src/store/store';
import { worldBoxesOf } from '../src/world/pieces';
import { createWorld, type World } from '../src/world/world';
import { fakeStorage } from './fake-storage';
import { ended } from './saved-files';

const DUNGEON = 3;
const BEGAN = '2026-12-28T12:00:00.000Z';
const rooms = { dungeon: dungeonOf(DUNGEON).room, practice: entry(ROOMS, 'practice') };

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

/** The player with 1 of health, so that the dummy of the practice room soon ends the run. */
const frail: DuelOptions['adapt'] = (setup) => ({
  ...setup,
  characters: setup.characters.map((spawn, id) =>
    id === 0 ? { ...spawn, character: { ...spawn.character, health: 1 } } : spawn,
  ),
});

function duelOf(level: LevelName, room: keyof typeof rooms = 'dungeon') {
  const adapt = room === 'practice' ? frail : undefined;
  return createDuel({ room: rooms[room], seed: DUNGEON, level, world: worlds[room], adapt });
}

/** A run of 130 ticks of this level, saved. */
function saved(level: LevelName, room: keyof typeof rooms = 'dungeon') {
  const storage = fakeStorage();
  const store = createStore(() => storage);
  const duel = duelOf(level, room);
  const writer = createWriter({
    duel,
    store,
    dungeon: DUNGEON,
    playerClass: 'warrior',
    level,
    build: 'test',
    newId: () => `a-${level}`,
    now: () => new Date(BEGAN),
    told: () => undefined,
  });
  for (let tick = 0; tick < 130; tick++) duel.tick();
  writer.write();
  return { storage, store, duel };
}

const fileIn = (store: Store): RunFile => readSavedRun(store) as RunFile;

/** Why the saved run cannot be taken up, or `read`. */
function reasonIn(store: Store): string {
  const read = readRunFile(readSavedRun(store));
  return read.ok ? 'read' : read.refusal.reason;
}

const queryOf = (level: LevelName): string =>
  runAddress({ dungeon: DUNGEON, playerClass: 'warrior', level });

describe('a saved run', () => {
  it('says nothing of Normal, and so reads as one from before the levels', () => {
    const { store } = saved('normal');

    expect(fileIn(store)).not.toHaveProperty('level');
    expect(reasonIn(store)).toBe('read');
  });

  it.each(['easy', 'hard'] as const)('says %s, and is taken up as it was left', async (level) => {
    const { store, duel } = saved(level);
    const found = findSavedRun(store);
    if (found?.kind !== 'run') throw new Error('There is no run to take up');
    const again = duelOf(level);

    expect(found.file.level).toBe(level);
    expect(await takeUp(again, found, { store, progress: () => undefined })).toBe(true);
    expect(hashSim(again.sim)).toBe(hashSim(duel.sim));
    expect(found.recording.setup).toEqual(duel.recording().setup);
  });

  it('on Easy is taken up with what he carried at the start', async () => {
    const { store } = saved('easy');
    const found = findSavedRun(store);
    if (found?.kind !== 'run') throw new Error('There is no run to take up');
    const again = duelOf('easy');

    expect(await takeUp(again, found, { store, progress: () => undefined })).toBe(true);

    expect(carriedOf(again.sim, 0, POTION)).toBe(2);
  });

  it('on Easy as it was before is refused, and the title says so and begins it again', () => {
    const level = entry(LEVELS, 'easy');
    const now = { ...level };
    Object.assign(level, { harmTaken: 1, carries: [] });
    let store: Store;
    try {
      ({ store } = saved('easy'));
    } finally {
      Object.assign(level, now);
    }

    expect(reasonIn(store)).toBe('content');
    expect(offerOf(findSavedRun(store))).toMatchObject({
      reason: 'The game’s content has changed since it was saved.',
      resume: null,
      again: '?dungeon=3&class=warrior&level=easy',
    });
  });

  it('is refused where the file of its level has changed, and one of Normal is not', () => {
    const hard = saved('hard').store;
    const normal = saved('normal').store;
    const level = entry(LEVELS, 'hard');
    const before = { ...level };
    Object.assign(level, { health: level.health + 0.5 });
    try {
      expect(reasonIn(hard)).toBe('content');
      expect(reasonIn(normal)).toBe('read');
    } finally {
      Object.assign(level, before);
    }
    expect(reasonIn(hard)).toBe('read');
  });

  it('of a level that there is not cannot be read, nor begun again', () => {
    const { storage, store } = saved('hard');
    const head = storage.items.get('mastema.run') ?? '';
    storage.items.set('mastema.run', head.replace('"level":"hard"', '"level":"brutal"'));

    expect(reasonIn(store)).toBe('unreadable');
    expect(offerOf(findSavedRun(store))).toMatchObject({
      line: 'A saved run',
      resume: null,
      again: null,
    });
  });
});

describe('the record', () => {
  it.each(['normal', 'easy', 'hard'] as const)('holds the %s run that died', (level) => {
    const { store, duel } = saved(level, 'practice');

    while (!duel.ending && duel.sim.tick < 3000) duel.tick();
    const [run] = readRecord(store);

    expect(run?.outcome).toBe('died');
    expect(run?.level).toBe(level === 'normal' ? undefined : level);
    expect(Object.hasOwn(run ?? {}, 'level')).toBe(level !== 'normal');
  });

  it('keeps the level of a run that is given up, by the title and by R', () => {
    const { store } = saved('hard');
    giveUpSavedRun(store);
    expect(readRecord(store)).toMatchObject([{ outcome: 'givenUp', level: 'hard' }]);

    const other = saved('easy');
    createRestart({
      duel: other.duel,
      anyTime: true,
      newSeed: () => 9,
      showSeed: () => undefined,
      refused: () => undefined,
    })('same');
    expect(readRecord(other.store)).toMatchObject([{ outcome: 'givenUp', level: 'easy' }]);
  });

  it('is listed with the level, and "Again" begins on it', () => {
    const [hard, plain] = linesOf([ended('b', 0), ended('a', 1, { level: 'hard' })]);

    expect(hard?.name).toBe('Rogue · Dungeon 7 · Hard · Died');
    expect(hard?.again).toEqual({ dungeon: 7, playerClass: 'rogue', level: 'hard' });
    expect(plain?.name).toBe('Rogue · Dungeon 7 · Died');
    expect(plain?.again).toEqual({ dungeon: 7, playerClass: 'rogue' });
  });
});

describe('an export', () => {
  it('carries the level of the saved run and of the record into another browser', async () => {
    const here = saved('hard');
    const text = JSON.stringify(exportOf(here.store).file);
    const read = await readExport({ size: text.length, text: () => Promise.resolve(text) });
    if (!read.ok) throw new Error(`The file is refused: ${read.reason}`);
    const storage = fakeStorage();
    const store = createStore(() => storage);

    importInto(store, read.file);

    expect(fileIn(store).level).toBe('hard');
    expect(reasonIn(store)).toBe('read');
  });
});

/** What the page of this address does with the store, and what it asked. */
async function opening(query: string, store: Store) {
  const asked: string[] = [];
  const opened = await openingOf(readOptions(query), store, (line) => {
    asked.push(line);
    return Promise.resolve(false);
  });
  return { opened, asked };
}

describe('the page of a run', () => {
  it('takes up the saved run of its own level, asking nothing', async () => {
    const { store } = saved('hard');

    const { opened, asked } = await opening(`${queryOf('hard')}&resume=1`, store);

    expect(opened).toMatchObject({ kind: 'run', file: { level: 'hard' } });
    expect(asked).toEqual([]);
  });

  it.each([
    ['hard', 'normal', 'Warrior · Dungeon 3 · Hard · 2 s played'],
    ['hard', 'easy', 'Warrior · Dungeon 3 · Hard · 2 s played'],
    ['normal', 'hard', 'Warrior · Dungeon 3 · 2 s played'],
  ] as const)('of another level asks, as for another class: %s then %s', async (was, is, line) => {
    const { store } = saved(was);

    expect(await opening(queryOf(is), store)).toEqual({ opened: 'title', asked: [line] });
    expect(await opening(`${queryOf(is)}&resume=1`, store)).toEqual({
      opened: 'title',
      asked: [],
    });
  });
});

describe('the addresses and the lines of a level', () => {
  it('go on with a run on its level, and begin its dungeon again on it', () => {
    const { storage, store } = saved('easy');

    expect(offerOf(findSavedRun(store))).toMatchObject({
      line: 'Warrior · Dungeon 3 · Easy · 2 s played',
      resume: '?dungeon=3&class=warrior&level=easy&resume=1',
    });
    const head = storage.items.get('mastema.run') ?? '';
    storage.items.set('mastema.run', head.replace(/"fingerprint":\d+/, '"fingerprint":1'));
    expect(offerOf(findSavedRun(store))).toMatchObject({
      line: 'Warrior · Dungeon 3 · Easy · 2 s played',
      again: '?dungeon=3&class=warrior&level=easy',
    });
  });

  it('keep the level for the other dungeon that N opens', () => {
    const href = 'http://localhost:5180/?dungeon=3&class=rogue&level=hard';

    expect(withDungeon(href, 4)).toBe('http://localhost:5180/?dungeon=4&class=rogue&level=hard');
  });

  it('tell a saved run of an import by its level', () => {
    const { store } = saved('hard');

    expect(savedLineOf(fileIn(store))).toBe(
      'Warrior · Dungeon 3 · Hard · 2 s played · begun 28 Dec 2026',
    );
  });
});
