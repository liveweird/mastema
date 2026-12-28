// The record of the runs that have ended (`src/save/record.ts`).
import type { RecordedRun, RunRecord } from '@mastema/contracts';
import schema from '@mastema/contracts/schemas/record.schema.json';
import { Ajv } from 'ajv';
import { describe, expect, it } from 'vitest';

import { hasEnded, isRecordedRun, readRecord, RECORD_SIZE, recordRun } from '../src/save/record';
import { createStore } from '../src/store/store';
import { fakeStorage } from './fake-storage';

const RUN: RecordedRun = {
  id: 'a-1',
  playerClass: 'rogue',
  dungeon: 7,
  outcome: 'escaped',
  taken: 2,
  treasures: 3,
  ticks: 9000,
  began: '2026-12-28T12:00:00.000Z',
};

function empty() {
  const storage = fakeStorage();
  return createStore(() => storage);
}

const holding = (value: unknown) => {
  const storage = fakeStorage({
    'mastema.record': typeof value === 'string' ? value : JSON.stringify(value),
  });
  return { storage, store: createStore(() => storage) };
};

describe('the record', () => {
  it('holds each run once, as it ended first, the latest last', () => {
    const store = empty();

    expect(recordRun(store, RUN)).toBe(true);
    expect(recordRun(store, { ...RUN, id: 'b-1' })).toBe(true);
    expect(recordRun(store, { ...RUN, outcome: 'died' })).toBe(true);

    expect(readRecord(store)).toEqual([RUN, { ...RUN, id: 'b-1' }]);
    expect([hasEnded(store, 'a-1'), hasEnded(store, 'c-1')]).toEqual([true, false]);
  });

  it(`keeps the last ${String(RECORD_SIZE)} runs`, () => {
    const store = empty();

    for (let n = 0; n < RECORD_SIZE + 5; n++) recordRun(store, { ...RUN, id: String(n) });

    const ids = readRecord(store).map(({ id }) => id);
    expect(ids).toHaveLength(200);
    expect([ids[0], ids.at(-1)]).toEqual(['5', '204']);
  });

  it('keeps the good entries of a broken list', () => {
    const { store } = holding([RUN, null, 'run', { ...RUN, ticks: 0 }, { ...RUN, id: 'b-1' }]);

    expect(readRecord(store).map(({ id }) => id)).toEqual(['a-1', 'b-1']);
  });

  it('keeps the worth of a run, and reads one from before treasure had a worth', () => {
    const { store } = holding([RUN, { ...RUN, id: 'b-1', worth: 350 }]);

    expect(readRecord(store)).toStrictEqual([RUN, { ...RUN, id: 'b-1', worth: 350 }]);
  });

  it.each(['{', '{}', 'null', '"runs"'])('is empty where the store holds %s', (text) => {
    expect(readRecord(holding(text).store)).toEqual([]);
  });

  it('is told of a store that does not take it', () => {
    const storage = fakeStorage();
    const store = createStore(() => ({
      ...storage,
      setItem: () => {
        throw new Error('full');
      },
    }));

    expect(recordRun(store, RUN)).toBe(false);
  });
});

describe('the guard and the schema', () => {
  const validate = new Ajv({ strict: true }).compile<RunRecord>(schema);

  it.each<[string, unknown]>([
    ['a run', RUN],
    ['one given up without treasure', { ...RUN, outcome: 'givenUp', taken: 0, treasures: 0 }],
    ['a time without parts of a second', { ...RUN, began: '2026-12-28T12:00:00Z' }],
    ['a run of more than an hour', { ...RUN, ticks: 300_000 }],
    ['the largest numbers', { ...RUN, dungeon: 0xffff_ffff, ticks: 0xffff_ffff }],
    ['a run that is not Normal', { ...RUN, level: 'easy' }],
    ['a run with the worth of what was taken', { ...RUN, worth: 350 }],
    ['a worth of nothing', { ...RUN, worth: 0 }],
    ['the largest worth', { ...RUN, worth: 1_000_000 }],
  ])('take %s', (_what, value) => {
    expect(validate([value]), JSON.stringify(validate.errors)).toBe(true);
    expect(isRecordedRun(value)).toBe(true);
  });

  const without = (key: string): unknown =>
    Object.fromEntries(Object.entries(RUN).filter(([name]) => name !== key));

  const wrong: [string, unknown][] = [
    ['nothing', null],
    ['a list', [RUN]],
    ['another key', { ...RUN, more: 1 }],
    ...Object.keys(RUN).flatMap((key): [string, unknown][] => [
      [`no ${key}`, without(key)],
      [`${key} that is null`, { ...RUN, [key]: null }],
    ]),
    ['an empty id', { ...RUN, id: '' }],
    ['an empty class', { ...RUN, playerClass: '' }],
    ['a dungeon above 32 bits', { ...RUN, dungeon: 0x1_0000_0000 }],
    ['another outcome', { ...RUN, outcome: 'fled' }],
    ['less than no treasure', { ...RUN, taken: -1 }],
    ['half a treasure', { ...RUN, treasures: 1.5 }],
    ['no tick', { ...RUN, ticks: 0 }],
    ['a day for a time', { ...RUN, began: '2026-12-28' }],
    ['a level of Normal', { ...RUN, level: 'normal' }],
    ['a level that there is not', { ...RUN, level: 'brutal' }],
    ['a level that is null', { ...RUN, level: null }],
    ['less than no worth', { ...RUN, worth: -1 }],
    ['half a worth', { ...RUN, worth: 1.5 }],
    ['a worth beyond the largest', { ...RUN, worth: 1_000_001 }],
    ['a worth that is null', { ...RUN, worth: null }],
  ];

  it.each(wrong)('refuse %s', (_what, value) => {
    expect(validate([value])).toBe(false);
    expect(isRecordedRun(value)).toBe(false);
  });

  it('hold the same number of runs', () => {
    expect(schema.maxItems).toBe(RECORD_SIZE);
  });
});
