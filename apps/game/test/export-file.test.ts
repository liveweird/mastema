// The file of an export (`src/save/export-file.ts`): what goes into it, what is refused of one that
// is read, and that a run comes through it to go on as it was.
import { type ExportFile } from '@mastema/contracts';
import recordSchema from '@mastema/contracts/schemas/record.schema.json';
import runSchema from '@mastema/contracts/schemas/save.schema.json';
import schema from '@mastema/contracts/schemas/export.schema.json';
import { hashSim, RECORDING_FORMAT, RULES_VERSION } from '@mastema/sim';
import { Ajv } from 'ajv';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { BURNABLES, PIECES } from '../src/content';
import { createDuel, type Duel } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { takeUp } from '../src/page/resume';
import {
  EXPORT_FORMAT,
  exportOf,
  isExportFile,
  MOST_BYTES,
  readExport,
} from '../src/save/export-file';
import { importInto } from '../src/save/import';
import { readRecord, recordRun } from '../src/save/record';
import { RUN_FORMAT, runFileOf, startOf } from '../src/save/run-file';
import { findSavedRun } from '../src/save/saved';
import { writeSavedRun } from '../src/save/stored';
import { createWriter } from '../src/save/writer';
import { createStore, type Store } from '../src/store/store';
import { worldBoxesOf } from '../src/world/pieces';
import { createWorld, type World } from '../src/world/world';
import { fakeStorage } from './fake-storage';
import { BEGAN, ended, exportFile, runFile, savedRun } from './saved-files';

const DUNGEON = 1;
const { room } = dungeonOf(DUNGEON);

let world: World;
beforeAll(async () => {
  world = await createWorld(worldBoxesOf(room, PIECES, BURNABLES));
});
afterAll(() => {
  world.destroy();
});

function empty(): Store {
  const storage = fakeStorage();
  return createStore(() => storage);
}

/** A page's game of dungeon 1, saved into the store. */
function page(store: Store) {
  const duel = createDuel({ room, seed: DUNGEON, world });
  const writer = createWriter({
    duel,
    store,
    dungeon: DUNGEON,
    playerClass: 'warrior',
    build: 'test',
    newId: () => 'run-1',
    now: () => new Date(BEGAN),
    told: () => undefined,
  });
  return { duel, writer };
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

/** A file as the game reads one that the player chose. */
const chosen = (value: unknown) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return { size: text.length, text: () => Promise.resolve(text) };
};

/** A run that was never played, but of the content as it is, so that it reads to the end. */
function fresh() {
  const start = startOf({ dungeon: 3, seed: 3, playerClass: 'warrior' });
  return runFileOf(
    {
      format: RECORDING_FORMAT,
      rulesVersion: RULES_VERSION,
      ...start,
      ticks: 10,
      commands: [],
      checkpoints: [{ tick: 10, hash: 1 }],
    },
    { build: 'test', dungeon: 3, playerClass: 'warrior', id: 'fresh', began: BEGAN },
  );
}

describe('an export', () => {
  it('holds the record and the saved run, and no settings', () => {
    const store = empty();
    store.write('settings', '{"loudness":5}');
    recordRun(store, ended('a'));
    const { duel, writer } = page(store);
    walk(duel, 700);
    writer.write();

    const { file, leftOut } = exportOf(store);

    expect(leftOut).toBe(false);
    expect(Object.keys(file)).toEqual(['format', 'record', 'run']);
    expect(file.record).toEqual([ended('a')]);
    expect(file.run).toMatchObject({ file: { id: 'run-1', ticks: 700 }, taken: 0 });
    expect(isExportFile(file)).toBe(true);
  });

  it('of an empty browser is read back', async () => {
    const { file } = exportOf(empty());

    expect(await readExport(chosen(file))).toEqual({ ok: true, file: exportFile() });
  });

  it('holds no run that the record knows as ended', () => {
    const store = empty();
    writeSavedRun(store, savedRun('a'));
    recordRun(store, ended('a'));

    expect(exportOf(store)).toMatchObject({ file: { run: null }, leftOut: false });
  });

  it('holds a run of other rules', () => {
    const store = empty();
    writeSavedRun(store, savedRun('a', 900, { rulesVersion: RULES_VERSION + 1 }));

    expect(exportOf(store).file.run?.file.id).toBe('a');
  });

  it.each<[string, (store: Store) => void]>([
    [
      'whose chunk is missing',
      (store) => {
        store.remove('run.1');
      },
    ],
    [
      'whose head is no JSON',
      (store) => {
        store.write('run', '{');
      },
    ],
    [
      'of another format',
      (store) => {
        writeSavedRun(store, savedRun('a', 9, { format: 7 }));
      },
    ],
  ])('leaves out a run %s, and says so', (_what, spoil) => {
    const store = empty();
    recordRun(store, ended('b'));
    writeSavedRun(store, savedRun('a'));
    spoil(store);

    expect(exportOf(store)).toMatchObject({ file: { run: null }, leftOut: true });
  });

  it('brings a run into an empty browser that goes on to the same as one never left', async () => {
    const never = createDuel({ room, seed: DUNGEON, world });
    walk(never, 700);
    const there = hashSim(never.sim);
    walk(never, 300);
    const from = empty();
    const first = page(from);
    walk(first.duel, 700);
    first.writer.write();

    const read = await readExport(chosen(exportOf(from).file));
    if (!read.ok) throw new Error(`The file is refused: ${read.reason}`);
    const into = empty();
    importInto(into, read.file);
    const taken = findSavedRun(into);
    if (taken?.kind !== 'run')
      throw new Error(`There is no run to take up: ${String(taken?.kind)}`);
    const duel = createDuel({ room, seed: DUNGEON, world });
    expect(await takeUp(duel, taken, { store: into, progress: () => undefined })).toBe(true);

    expect(hashSim(duel.sim)).toBe(there);
    walk(duel, 300);
    expect(hashSim(duel.sim)).toBe(hashSim(never.sim));
    expect(readRecord(into)).toEqual([]);
  });
});

describe('a file that is chosen', () => {
  it('is read where it holds a run of the content as it is', async () => {
    const file = exportFile([ended('a')], { file: fresh(), taken: 0, treasures: 1 });

    expect(await readExport(chosen(file))).toEqual({ ok: true, file });
  });

  it('is read where its run is of other rules', async () => {
    const file = exportFile([], savedRun('a', 9, { rulesVersion: RULES_VERSION + 1 }));

    expect(await readExport(chosen(file))).toEqual({ ok: true, file });
  });

  it.each<[string, unknown]>([
    ['no JSON', 'runs'],
    ['nothing', ''],
    ['a list', []],
    ['a run file alone', runFile('a')],
    ['of no format', { record: [], run: null }],
    ['of a format that there never was', { ...exportFile(), format: 0 }],
    ['of a broken record', { ...exportFile(), record: [{ id: 'a' }] }],
    [
      'with a run whose commands are broken',
      exportFile([], {
        file: { ...fresh(), commands: ['!!!'] },
        taken: 0,
        treasures: 1,
      }),
    ],
  ])('is refused where it is %s', async (_what, value) => {
    expect(await readExport(chosen(value))).toEqual({ ok: false, reason: 'notOurs' });
  });

  it.each<[string, unknown]>([
    ['its format is newer', { format: EXPORT_FORMAT + 1, other: true }],
    ['the format of its run is', exportFile([], savedRun('a', 9, { format: RUN_FORMAT + 1 }))],
  ])('is refused as newer where %s', async (_what, value) => {
    expect(await readExport(chosen(value))).toEqual({ ok: false, reason: 'newer' });
  });

  it('is refused unread where it is too large', async () => {
    const huge = { size: MOST_BYTES + 1, text: () => Promise.reject(new Error('read')) };

    expect(await readExport(huge)).toEqual({ ok: false, reason: 'tooLarge' });
  });

  it('is refused where the browser cannot read it', async () => {
    const gone = { size: 10, text: () => Promise.reject(new Error('gone')) };

    expect(await readExport(gone)).toEqual({ ok: false, reason: 'notOurs' });
  });
});

describe('the guard and the schema', () => {
  const ajv = new Ajv({ strict: true });
  ajv.addSchema(recordSchema, 'record.schema.json');
  ajv.addSchema(runSchema, 'save.schema.json');
  const validate = ajv.compile<ExportFile>(schema);

  const run = savedRun('a');

  it.each<[string, unknown]>([
    ['an empty one', exportFile()],
    ['a record and a run', exportFile([ended('a'), ended('b')], run)],
    ['a run without commands', exportFile([], savedRun('a', 9, { commands: [] }))],
    [
      'runs of another level',
      exportFile([ended('a', 0, { level: 'easy' })], savedRun('b', 9, { level: 'hard' })),
    ],
    [
      'runs with the worth of what was taken',
      exportFile([ended('a', 0, { worth: 350 })], { ...run, worth: 100 }),
    ],
  ])('take %s', (_what, value) => {
    expect(validate(value), JSON.stringify(validate.errors)).toBe(true);
    expect(isExportFile(value)).toBe(true);
  });

  const without = (value: object, key: string): unknown =>
    Object.fromEntries(Object.entries(value).filter(([name]) => name !== key));
  const whole = exportFile([ended('a')], run);
  const many = Array.from({ length: 201 }, (_, n) => ended(String(n)));

  const wrong: [string, unknown][] = [
    ['nothing', null],
    ['a list', [whole]],
    ['another key', { ...whole, settings: {} }],
    ...Object.keys(whole).map((key): [string, unknown] => [`no ${key}`, without(whole, key)]),
    ...Object.keys(run).flatMap((key): [string, unknown][] => [
      [`a run without ${key}`, { ...whole, run: without(run, key) }],
      [`a run whose ${key} is null`, { ...whole, run: { ...run, [key]: null } }],
    ]),
    ['a format that is a text', { ...whole, format: '1' }],
    ['a format of none', { ...whole, format: 0 }],
    ['a record that is null', { ...whole, record: null }],
    ['a broken entry', { ...whole, record: [{ ...ended('a'), ticks: 0 }] }],
    ['a record longer than one is', { ...whole, record: many }],
    ['a run with another key', { ...whole, run: { ...run, chunks: 2 } }],
    ['a broken run', { ...whole, run: { ...run, file: { ...run.file, ticks: 0 } } }],
    ['less than no treasure', { ...whole, run: { ...run, taken: -1 } }],
    ['half a treasure', { ...whole, run: { ...run, treasures: 0.5 } }],
    ['less than no worth', { ...whole, run: { ...run, worth: -1 } }],
    ['half a worth', { ...whole, run: { ...run, worth: 0.5 } }],
    ['a worth that is null', { ...whole, run: { ...run, worth: null } }],
    ['less than no worth of an entry', { ...whole, record: [{ ...ended('a'), worth: -1 }] }],
    [
      'a level of an entry that there is not',
      { ...whole, record: [{ ...ended('a'), level: 'x' }] },
    ],
    [
      'a level of a run that there is not',
      { ...whole, run: { ...run, file: { ...run.file, level: 'x' } } },
    ],
  ];

  it.each(wrong)('refuse %s', (_what, value) => {
    expect(validate(value)).toBe(false);
    expect(isExportFile(value)).toBe(false);
  });
});
