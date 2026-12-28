// An export joined to what a browser holds (`src/save/import.ts`): what comes in, what stays, and
// that nothing of it undoes the end of a run.
import type { RecordedRun } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { type Answer, type Imported, importInto } from '../src/save/import';
import { joinRecords, readRecord, RECORD_SIZE, recordRun } from '../src/save/record';
import { findSavedRun } from '../src/save/saved';
import { readSavedRun, writeSavedRun } from '../src/save/stored';
import { createStore } from '../src/store/store';
import { fakeStorage, type FakeStorage } from './fake-storage';
import { ended, exportFile, savedRun } from './saved-files';

/** A browser that holds these. */
function browser(record: readonly RecordedRun[] = [], run = savedRun('here'), saved = false) {
  const storage = fakeStorage({ 'mastema.settings': 'kept' });
  const store = createStore(() => storage);
  for (const entry of record) recordRun(store, entry);
  if (saved) writeSavedRun(store, run);
  return { storage, store };
}

const playing = (record: readonly RecordedRun[] = [], run = savedRun('here')) =>
  browser(record, run, true);

const ids = (record: readonly RecordedRun[]) => record.map(({ id }) => id);
const held = (storage: FakeStorage) => [...storage.items].sort(([a], [b]) => a.localeCompare(b));
const savedIdOf = (storage: FakeStorage): unknown =>
  (JSON.parse(storage.items.get('mastema.run') ?? 'null') as { id?: unknown } | null)?.id ?? null;

function done(result: ReturnType<typeof importInto>): Imported {
  if (result.kind !== 'done') throw new Error(`The import is not done: ${result.kind}`);
  return result;
}

/** So many runs, one a minute, from the minute given. */
const many = (name: string, count: number, from: number): RecordedRun[] =>
  Array.from({ length: count }, (_, n) => ended(`${name}-${String(n)}`, from + n));

describe('two records', () => {
  const here = [ended('a', 1), ended('both', 3, { outcome: 'died' })];
  const there = [ended('b', 2), ended('both', 3, { outcome: 'escaped' }), ended('c', 4)];

  it('are joined by when their runs began, the first one winning for a run of both', () => {
    expect(ids(joinRecords(here, there))).toEqual(['a', 'b', 'both', 'c']);
    expect(ids(joinRecords(there, here))).toEqual(['a', 'b', 'both', 'c']);
    expect(joinRecords(here, there)[2]?.outcome).toBe('died');
    expect(joinRecords(there, here)[2]?.outcome).toBe('escaped');
  });

  it('hold each run once, even of one list alone', () => {
    expect(ids(joinRecords([], [ended('a'), ended('a')]))).toEqual(['a']);
  });
});

describe('an import into the record', () => {
  it('adds what is new, and changes nothing that is here', () => {
    const here = [ended('dead', 5, { outcome: 'died' })];
    const { store } = browser(here);
    const file = exportFile([ended('dead', 5, { outcome: 'escaped' }), ended('new', 6)]);

    expect(done(importInto(store, file))).toMatchObject({ added: 1, run: 'none' });
    expect(readRecord(store)).toEqual([here[0], ended('new', 6)]);
  });

  it('takes no death away with an empty file', () => {
    const { storage, store } = browser([ended('dead')]);
    const before = held(storage);

    expect(done(importInto(store, exportFile())).added).toBe(0);
    expect(held(storage)).toEqual(before);
  });

  it('does nothing the second time', () => {
    const { storage, store } = browser([ended('a', 1)]);
    const file = exportFile([ended('b', 2), ended('c', 0)], savedRun('far'));
    importInto(store, file);
    const once = held(storage);

    expect(done(importInto(store, file)).added).toBe(0);
    expect(held(storage)).toEqual(once);
  });

  it(`keeps the last ${String(RECORD_SIZE)} by when they began, from either side`, () => {
    const { store } = browser(many('here', 150, 100));
    const file = exportFile([...many('old', 40, 0), ...many('new', 100, 1000)]);

    expect(done(importInto(store, file)).added).toBe(100);
    const kept = ids(readRecord(store));
    expect(kept).toHaveLength(RECORD_SIZE);
    expect([kept[0], kept.at(-1)]).toEqual(['here-50', 'new-99']);
  });
});

describe('the saved run of a file', () => {
  it('is taken where none is saved, whole', () => {
    const { store } = browser();

    expect(done(importInto(store, exportFile([], savedRun('far')))).run).toBe('taken');
    expect(readSavedRun(store)).toEqual(savedRun('far').file);
  });

  it('is taken though the rules have changed, and then refused as any other', () => {
    const { store } = browser();

    importInto(store, exportFile([], savedRun('far', 900, { rulesVersion: 999 })));

    expect(findSavedRun(store)).toMatchObject({ kind: 'refused', refusal: { reason: 'rules' } });
  });

  it.each<[string, readonly RecordedRun[], readonly RecordedRun[]]>([
    ['this browser', [ended('far')], []],
    ['the file itself', [], [ended('far')]],
  ])('is not taken where %s knows it as ended', (_who, here, there) => {
    const { storage, store } = browser(here);

    expect(done(importInto(store, exportFile(there, savedRun('far')))).run).toBe('ended');
    expect(savedIdOf(storage)).toBeNull();
  });

  // The record is cut to its size only after its ids have been asked.
  it.each<[string, readonly RecordedRun[], readonly RecordedRun[]]>([
    ['here', [ended('far', 0)], many('new', RECORD_SIZE, 100)],
    ['in the file', many('new', RECORD_SIZE, 100), [ended('far', 0)]],
  ])('stays dead as newer runs push its end, %s, out of the record', (_where, here, there) => {
    const { storage, store } = browser(here);

    expect(done(importInto(store, exportFile(there, savedRun('far')))).run).toBe('ended');
    expect(savedIdOf(storage)).toBeNull();
    expect(ids(readRecord(store))).not.toContain('far');
  });
});

describe('a saved run here', () => {
  it('goes where the file knows it as ended, with nothing asked', () => {
    const { storage, store } = playing();

    const result = done(importInto(store, exportFile([ended('here')], savedRun('far'))));

    expect(result).toMatchObject({ run: 'taken', endedHere: true, added: 1 });
    expect(savedIdOf(storage)).toBe('far');
    expect(readRecord(store)).toEqual([ended('here')]);
  });

  it('goes where its end is in the file and too old for the record', () => {
    const { storage, store } = playing();
    const file = exportFile([ended('here', 0), ...many('new', RECORD_SIZE - 1, 100)]);
    recordRun(store, ended('other', 50));

    expect(done(importInto(store, file)).endedHere).toBe(true);
    expect(savedIdOf(storage)).toBeNull();
  });

  it('stays, unasked, where the file brings none', () => {
    const { storage, store } = playing();

    importInto(store, exportFile([ended('a')]));

    expect(savedIdOf(storage)).toBe('here');
  });

  it('is asked about where the file brings another, and until then nothing is changed', () => {
    const { storage, store } = playing([ended('a')]);
    const before = held(storage);

    expect(importInto(store, exportFile([ended('b')], savedRun('far')))).toEqual({
      kind: 'ask',
      asked: 'here',
    });
    expect(held(storage)).toEqual(before);
  });

  const answer = (keep: Answer['keep']): Answer => ({ keep, asked: 'here' });

  it('kept, stays as it is, and the records are joined', () => {
    const { storage, store } = playing();
    const before = readSavedRun(store);

    const file = exportFile([ended('b')], savedRun('far'));
    const result = done(importInto(store, file, answer('here')));

    expect(result).toMatchObject({ run: 'kept', added: 1 });
    expect(savedIdOf(storage)).toBe('here');
    expect(readSavedRun(store)).toEqual(before);
    expect(ids(readRecord(store))).toEqual(['b']);
  });

  it('given up for the file’s, goes into the record as with a new start', () => {
    const { store } = playing([], savedRun('here', 500));

    const result = done(importInto(store, exportFile([], savedRun('far')), answer('file')));

    expect(result).toMatchObject({ run: 'taken', added: 0 });
    expect(readSavedRun(store)).toEqual(savedRun('far').file);
    expect(readRecord(store)).toMatchObject([
      { id: 'here', outcome: 'givenUp', ticks: 500, taken: 1, treasures: 2 },
    ]);
  });

  it('is asked about again where it is no longer the one of the answer', () => {
    const { storage, store } = playing([], savedRun('later'));

    const result = importInto(store, exportFile([], savedRun('far')), answer('file'));

    expect(result).toEqual({ kind: 'ask', asked: 'later' });
    expect(savedIdOf(storage)).toBe('later');
  });

  it.each<[string, number, 'taken' | 'kept']>([
    ['further', 901, 'taken'],
    ['as far', 900, 'kept'],
    ['less far', 100, 'kept'],
  ])('of the same run as one played %s: nothing is asked', (_how, ticks, run) => {
    const { store } = playing();

    const file = exportFile([], savedRun('here', ticks));

    expect(done(importInto(store, file)).run).toBe(run);
    expect(findSavedRun(store)).toMatchObject({ ticks: run === 'taken' ? ticks : 900 });
    expect(readRecord(store)).toEqual([]);
  });

  it('of the same run gives way where it cannot be read, however far it was', () => {
    const { storage, store } = playing();
    storage.items.delete('mastema.run.1');

    const file = exportFile([], savedRun('here', 100));

    expect(done(importInto(store, file)).run).toBe('taken');
    expect(readSavedRun(store)).toEqual(savedRun('here', 100).file);
  });
});

/** A storage with room for so many characters, of keys and values together. */
function cramped(items: ReadonlyMap<string, string>, room: number) {
  const storage = fakeStorage(Object.fromEntries(items));
  const used = (): number =>
    [...storage.items].reduce((sum, [key, value]) => sum + key.length + value.length, 0);
  const store = createStore(() => ({
    ...storage,
    setItem: (key, value) => {
      const old = storage.items.get(key);
      const freed = old === undefined ? 0 : key.length + old.length;
      if (used() - freed + key.length + value.length > room) throw new Error('full');
      storage.setItem(key, value);
    },
  }));
  return { storage, store, used };
}

describe('a store that fills up in the middle of an import', () => {
  const far = savedRun('far', 900, { commands: ['x'.repeat(400), 'y'.repeat(400), 'z'] });
  const file = exportFile(many('new', 5, 100), far);

  it.each<[string, ReturnType<typeof browser>, Answer | undefined]>([
    ['nothing saved', browser([ended('a')]), undefined],
    ['a run saved that is given up', playing([ended('a')]), { keep: 'file', asked: 'here' }],
    ['the same run saved', playing([ended('a')], savedRun('far', 100)), undefined],
  ])('leaves what was there, with %s', (_what, { storage }, answer) => {
    const before = held(storage);
    let refusals = 0;
    for (let room = cramped(storage.items, 0).used(); ; room += 7) {
      const full = cramped(storage.items, room);
      if (importInto(full.store, file, answer).kind !== 'full') {
        expect(readSavedRun(full.store)).toEqual(far.file);
        break;
      }
      expect(held(full.storage), `with room for ${String(room)}`).toEqual(before);
      refusals += 1;
    }
    expect(refusals).toBeGreaterThan(50);
  });
});
