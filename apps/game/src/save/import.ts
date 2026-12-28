// An export joined to what the browser holds. The records are joined and never replaced, and what
// either side knows as ended is never taken up again. No engine and no DOM, so that tests run it in
// Node.
import type { ExportFile } from '@mastema/contracts';

import { allOrNothing, type Store } from '../store/store';
import type { ExportedRun } from './export-file';
import { joinRecords, readRecord, RECORD_SIZE, writeRecord } from './record';
import { findSavedRun } from './saved';
import { givenUpOf, removeSavedRun, savedId, writeSavedRun } from './stored';

/** Which run the player keeps, of the one saved here and the one of the file. */
export interface Answer {
  readonly keep: 'here' | 'file';
  /** The run that was saved here as he was asked. */
  readonly asked: string;
}

export interface Imported {
  readonly kind: 'done';
  /** How many runs the record holds now that it did not, from the file. */
  readonly added: number;
  /**
   * What became of the run of the file: there is none, it is saved now, the one saved here stays in
   * its place, or it has ended.
   */
  readonly run: 'none' | 'taken' | 'kept' | 'ended';
  /** The run that was saved here had ended, as the file knows it. */
  readonly endedHere: boolean;
}

export type ImportResult =
  | Imported
  /** Another run is saved here: nothing is done until the player says which to keep. */
  | { readonly kind: 'ask'; readonly asked: string }
  /** The browser has no room, and holds what it held. */
  | { readonly kind: 'full' };

/** The run that is saved here, as far as an import goes by it. */
interface Here {
  readonly id: string;
  /** How far it was played, or `null` where it cannot be read. */
  readonly ticks: number | null;
}

function savedHere(store: Store): Here | null {
  const saved = findSavedRun(store);
  if (saved === null) return null;
  const id = savedId(store);
  const broken = saved.kind === 'refused' && saved.refusal.reason === 'unreadable';
  const ticks = saved.kind === 'run' ? saved.file.ticks : saved.ticks;
  return { id: typeof id === 'string' ? id : '', ticks: broken ? null : ticks };
}

/**
 * What becomes of the run of the file, or `'ask'`. `ended` holds every id that either side knows as
 * ended, before any is cut for room.
 */
function fateOf(
  theirs: ExportedRun | null,
  here: Here | null,
  ended: ReadonlySet<string>,
  answer: Answer | undefined,
): Imported['run'] | 'ask' {
  if (theirs === null) return 'none';
  const { id, ticks } = theirs.file;
  if (ended.has(id)) return 'ended';
  if (here === null || ended.has(here.id)) return 'taken';
  // The same run: the one that was played further, with nothing to ask.
  if (here.id === id) return here.ticks === null || ticks > here.ticks ? 'taken' : 'kept';
  if (answer?.asked !== here.id) return 'ask';
  return answer.keep === 'file' ? 'taken' : 'kept';
}

/** Takes an export in, whole or not at all. Ask again with the answer where it asks. */
export function importInto(store: Store, file: ExportFile, answer?: Answer): ImportResult {
  // First, for it removes what is left of a run that has ended here.
  const here = savedHere(store);
  const before = readRecord(store);
  const joined = joinRecords(before, file.record);
  const ended = new Set(joined.map(({ id }) => id));
  const run = fateOf(file.run, here, ended, answer);
  if (run === 'ask') return { kind: 'ask', asked: here?.id ?? '' };

  const endedHere = here !== null && ended.has(here.id);
  const replaced = run === 'taken' && here !== null && !endedHere && here.id !== file.run?.file.id;
  // As a new start does, the file's run gives up the one that was here.
  const givenUp = replaced ? givenUpOf(store) : null;
  const record = givenUp ? joinRecords(joined, [givenUp]) : joined;

  const stored = allOrNothing(store, (through) => {
    // The save goes first: it makes room.
    if (run === 'taken' || endedHere) removeSavedRun(through);
    if (!writeRecord(through, record)) return false;
    return run !== 'taken' || file.run === null || writeSavedRun(through, file.run);
  });
  if (!stored) return { kind: 'full' };

  const had = new Set(before.map(({ id }) => id));
  const added = record.slice(-RECORD_SIZE).filter(({ id }) => !had.has(id) && id !== givenUp?.id);
  return { kind: 'done', added: added.length, run, endedHere };
}
