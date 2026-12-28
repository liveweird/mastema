// The run in progress as the store holds it (`src/save/stored.ts`): a head and chunks.
import { describe, expect, it } from 'vitest';

import { readRecord } from '../src/save/record';
import {
  giveUpSavedRun,
  readKeptRun,
  readSavedRun,
  removeSavedRun,
  writeSavedRun,
} from '../src/save/stored';
import { createStore } from '../src/store/store';
import { fakeStorage } from './fake-storage';
import { savedRun } from './saved-files';

const HEAD = {
  format: 1,
  id: 'a-1',
  playerClass: 'warrior',
  dungeon: 3,
  ticks: 500,
  began: '2026-12-28T12:00:00.000Z',
  chunks: 2,
  taken: 1,
  treasures: 2,
};

/** A storage with this head and the chunks that are named, and what is not the game's. */
function held(head: unknown, chunks: readonly number[] = [0, 1]) {
  const storage = fakeStorage({
    'mastema.settings': 'kept',
    'run.0': 'of another project',
    ...(head !== null && {
      'mastema.run': typeof head === 'string' ? head : JSON.stringify(head),
    }),
    ...Object.fromEntries(chunks.map((n) => [`mastema.run.${String(n)}`, `chunk ${String(n)}`])),
  });
  return { storage, store: createStore(() => storage) };
}

const OTHERS = ['mastema.settings', 'run.0'];

describe('the saved run', () => {
  it('is put together as a file: the head but its own keys, with the chunks in their order', () => {
    const { store } = held(HEAD);

    expect(readSavedRun(store)).toEqual({
      format: 1,
      id: 'a-1',
      playerClass: 'warrior',
      dungeon: 3,
      ticks: 500,
      began: '2026-12-28T12:00:00.000Z',
      commands: ['chunk 0', 'chunk 1'],
    });
  });

  it('keeps the worth of the head out of the file', () => {
    expect(readSavedRun(held({ ...HEAD, worth: 350 }).store)).not.toHaveProperty('worth');
  });

  it.each<[string, unknown, number[]?]>([
    ['nothing', null, []],
    ['a head that is no JSON', '{'],
    ['a head that is a list', [HEAD]],
    ['a head without its count of chunks', { ...HEAD, chunks: undefined }],
    ['a count that is none', { ...HEAD, chunks: -1 }],
    ['a chunk that is missing', HEAD, [0]],
    ['a count beyond all runs', { ...HEAD, chunks: 1e12 }],
  ])('is whole or nothing: %s', (_what, head, chunks) => {
    expect(readSavedRun(held(head, chunks).store)).toBeNull();
  });

  it('is removed wholly, with the chunks that no head counts', () => {
    const { storage, store } = held(HEAD, [0, 1, 2]);

    removeSavedRun(store);

    expect([...storage.items.keys()]).toEqual(OTHERS);
  });

  it('given up, goes into the record and is removed', () => {
    const { storage, store } = held(HEAD);

    giveUpSavedRun(store);

    expect(readRecord(store)).toEqual([
      {
        id: 'a-1',
        playerClass: 'warrior',
        dungeon: 3,
        outcome: 'givenUp',
        taken: 1,
        treasures: 2,
        ticks: 500,
        began: '2026-12-28T12:00:00.000Z',
      },
    ]);
    expect([...storage.items.keys()]).toEqual([...OTHERS, 'mastema.record']);
  });

  it('given up, goes into the record with the worth of what was taken', () => {
    const { store } = held({ ...HEAD, worth: 350 });

    giveUpSavedRun(store);

    expect(readRecord(store)).toMatchObject([{ taken: 1, worth: 350 }]);
  });

  // A head from before treasure had a worth states none, and none is made up for it.
  it('given up, names no worth where its head has none', () => {
    const { store } = held(HEAD);

    giveUpSavedRun(store);

    expect(readRecord(store)[0]).not.toHaveProperty('worth');
    expect(readKeptRun(held(HEAD).store)).not.toHaveProperty('worth');
  });

  it.each<[string, { worth?: number }]>([
    ['its worth', { worth: 350 }],
    ['no worth where it has none', {}],
  ])('is written and read back with %s', (_what, worth) => {
    const { store } = held(null, []);
    const run = { ...savedRun('a'), ...worth };

    writeSavedRun(store, run);

    expect(readKeptRun(store)).toStrictEqual(run);
  });

  it.each<[string, unknown]>([
    ['there is none', null],
    ['its head cannot be read', '{'],
  ])('given up where %s, records nothing and leaves nothing of it', (_what, head) => {
    const { storage, store } = held(head);

    giveUpSavedRun(store);

    expect(readRecord(store)).toEqual([]);
    expect([...storage.items.keys()]).toEqual(OTHERS);
  });
});
