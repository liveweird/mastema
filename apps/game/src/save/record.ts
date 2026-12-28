// The record at `mastema.record`: the runs that have ended (contracts/schemas/record.schema.json),
// the latest last. A run that it holds has ended for good.
import type { RecordedRun, RunRecord } from '@mastema/contracts';

import type { Store } from '../store/store';
import {
  type Check,
  LEVEL_OF_A_RUN,
  parsed,
  shaped,
  text,
  time,
  UINT32,
  whole,
  WORTH_OF_A_RUN,
} from './shape';

const KEY = 'record';

/** How many runs it keeps. */
export const RECORD_SIZE = 200;

const OUTCOMES: readonly unknown[] = ['escaped', 'died', 'givenUp'];
const TREASURES = whole(0, 1_000_000);

const RUN: Readonly<Record<Exclude<keyof RecordedRun, 'level' | 'worth'>, Check>> = {
  id: text,
  playerClass: text,
  dungeon: UINT32,
  outcome: (value) => OUTCOMES.includes(value),
  taken: TREASURES,
  treasures: TREASURES,
  ticks: whole(1, 0xffff_ffff),
  began: time,
};

/** Whether a value has the shape that the schema states for a run. */
export function isRecordedRun(value: unknown): value is RecordedRun {
  return shaped(RUN, { ...LEVEL_OF_A_RUN, ...WORTH_OF_A_RUN })(value);
}

/** The record as it is stored: of a broken list the good entries, and of anything else none. */
export function readRecord(store: Store): RunRecord {
  const held = parsed(store.read(KEY));
  return Array.isArray(held) ? held.filter(isRecordedRun).slice(-RECORD_SIZE) : [];
}

/** Stores these runs, the last of them as many as it keeps. Returns whether the store took them. */
export function writeRecord(store: Store, runs: readonly RecordedRun[]): boolean {
  return store.write(KEY, JSON.stringify(runs.slice(-RECORD_SIZE)));
}

/** When the run began, as a number that sorts. A time that there is not counts as the oldest. */
export function beganAt({ began }: Pick<RecordedRun, 'began'>): number {
  return Date.parse(began) || 0;
}

/**
 * The runs of both, each id once, by when they began. For an id that both know, the one of `first`
 * stands. None is left out, however many they are: `writeRecord` cuts them.
 */
export function joinRecords(
  first: readonly RecordedRun[],
  second: readonly RecordedRun[],
): RunRecord {
  const known = new Map<string, RecordedRun>();
  for (const run of [...first, ...second]) if (!known.has(run.id)) known.set(run.id, run);
  return [...known.values()].sort((a, b) => beganAt(a) - beganAt(b));
}

export function hasEnded(store: Store, id: string): boolean {
  return readRecord(store).some((run) => run.id === id);
}

/**
 * Adds a run, unless its id is there already: a run ends once, and what is said of it first stays.
 * Returns whether the record holds it.
 */
export function recordRun(store: Store, run: RecordedRun): boolean {
  const record = readRecord(store);
  if (record.some(({ id }) => id === run.id)) return true;
  return writeRecord(store, [...record, run]);
}
