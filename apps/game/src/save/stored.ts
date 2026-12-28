// The run in progress as the store holds it: a head at `mastema.run`, which is its file but for the
// commands, with the count of their chunks and what its treasure comes to, and the chunks at
// `mastema.run.0`, `.1` and so on, so that each write adds only what is new. A chunk is written
// before the head that counts it: a page that is killed between the two leaves the run as it was
// before. The head of a run that came out otherwise when it was run again says on which tick
// (`differsAt`).
import type { ExportFile, RecordedRun, RunFile } from '@mastema/contracts';

import type { TreasureCount } from '../hud/treasure';
import type { Store } from '../store/store';
import { isRecordedRun, recordRun } from './record';
import { isObject, parsed, whole } from './shape';

const HEAD = 'run';
const chunkKey = (index: number): string => `${HEAD}.${String(index)}`;

export interface SavedHead
  extends Omit<RunFile, 'commands'>, Readonly<Omit<TreasureCount, 'worth'>> {
  readonly chunks: number;
  /** Left out by a run from before treasure had a worth. */
  readonly worth?: number;
  /** The tick on which it came out otherwise when it was run again. */
  readonly differsAt?: number;
}

/** What a head has that the file has not. */
const OF_THE_HEAD: readonly string[] = ['chunks', 'taken', 'treasures', 'worth', 'differsAt'];
/** Each is read in turn and the first that is missing ends it: this only refuses nonsense. */
const CHUNKS = whole(0, 1_000_000);

export function writeChunk(store: Store, index: number, chunk: string): boolean {
  return store.write(chunkKey(index), chunk);
}

/** Returns the text that the store now holds, or `null` where it does not take it. */
export function writeHead(store: Store, head: SavedHead): string | null {
  const json = JSON.stringify(head);
  return store.write(HEAD, json) ? json : null;
}

/** The head as it is stored, to tell whether it is still the one that was written. */
export function headText(store: Store): string | null {
  return store.read(HEAD);
}

/** Whether anything is saved, whatever it is. */
export function hasSavedRun(store: Store): boolean {
  return headText(store) !== null;
}

/** The fields of the head, or `null` where there is none or it is no object. */
export function headOfStore(store: Store): Readonly<Record<string, unknown>> | null {
  const head = parsed(headText(store));
  return isObject(head) ? head : null;
}

/** Marks the saved run as one that differs, unless its head is no longer `held`. */
export function markDiffers(store: Store, held: string, tick: number): void {
  const head = parsed(held);
  if (headText(store) !== held || !isObject(head)) return;
  store.write(HEAD, JSON.stringify({ ...head, differsAt: tick }));
}

/** The id of the run that is saved, if one is and it can be told. */
export function savedId(store: Store): unknown {
  return headOfStore(store)?.['id'];
}

/**
 * The saved run put together as a file, for `readRunFile` to check: whole, or `null` where there is
 * none or a part of it is missing.
 */
export function readSavedRun(store: Store): unknown {
  const head = headOfStore(store);
  const chunks = head?.['chunks'];
  if (!head || !CHUNKS(chunks)) return null;
  const commands: string[] = [];
  for (let index = 0; index < (chunks as number); index++) {
    const chunk = store.read(chunkKey(index));
    if (chunk === null) return null;
    commands.push(chunk);
  }
  const file = Object.entries(head).filter(([key]) => !OF_THE_HEAD.includes(key));
  return { ...Object.fromEntries(file), commands };
}

/** Removes the saved run, whatever of it there is. */
export function removeSavedRun(store: Store): void {
  // The head first: a page that is killed on the way leaves no save rather than half of one.
  store.remove(HEAD);
  // Then the chunks from the last down, so that what is left of them is found again from the first.
  // There may be one that no head has counted.
  let count = 0;
  while (store.read(chunkKey(count)) !== null) count++;
  while (count-- > 0) store.remove(chunkKey(count));
}

/** Puts the run that has ended into the record, and removes its save if the store holds that. */
export function endRun(store: Store, run: RecordedRun): void {
  const recorded = recordRun(store, run);
  if (savedId(store) === run.id) removeSavedRun(store);
  // A full store has room again once the save is gone.
  if (!recorded) recordRun(store, run);
}

/** The worth that a head states, or nothing for one from before treasure had a worth. */
const worthOfHead = (head: Readonly<Record<string, unknown>>): object =>
  head['worth'] === undefined ? {} : { worth: head['worth'] };

/** What the record says of the saved run once it is given up, or `null` where that is no run. */
export function givenUpOf(store: Store): RecordedRun | null {
  const head = headOfStore(store);
  const run = head && {
    id: head['id'],
    playerClass: head['playerClass'],
    ...(head['level'] !== undefined && { level: head['level'] }),
    dungeon: head['dungeon'],
    outcome: 'givenUp',
    taken: head['taken'],
    treasures: head['treasures'],
    ...worthOfHead(head),
    ticks: head['ticks'],
    began: head['began'],
  };
  return isRecordedRun(run) ? run : null;
}

/** Ends the saved run as given up, for another one takes its place. */
export function giveUpSavedRun(store: Store): void {
  const run = givenUpOf(store);
  if (run) endRun(store, run);
  // What is no run is in the way all the same.
  else removeSavedRun(store);
}

/** The saved run as an export holds it, for `isExportedRun` to check: `null` for none. */
export function readKeptRun(store: Store): unknown {
  const head = headOfStore(store);
  return (
    head && {
      file: readSavedRun(store),
      taken: head['taken'],
      treasures: head['treasures'],
      ...worthOfHead(head),
    }
  );
}

/** Writes a run that a file has brought, where none is saved. Whether the store took all of it. */
export function writeSavedRun(store: Store, run: NonNullable<ExportFile['run']>): boolean {
  const { file, ...treasure } = run;
  const { commands, ...head } = file;
  return (
    commands.every((chunk, index) => writeChunk(store, index, chunk)) &&
    writeHead(store, { ...head, chunks: commands.length, ...treasure }) !== null
  );
}
