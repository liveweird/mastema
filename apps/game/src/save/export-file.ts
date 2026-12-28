// The file that "Export" writes and "Import" reads (contracts/schemas/export.schema.json): the record
// and the saved run, whole, and no settings. What an import does with it is in import.ts. No engine
// and no DOM, so that tests run it in Node.
import type { ExportFile } from '@mastema/contracts';

import type { Store } from '../store/store';
import { isRunFile, readRunFile } from './read';
import { isRecordedRun, readRecord, RECORD_SIZE } from './record';
import { RUN_FORMAT } from './run-file';
import { findSavedRun } from './saved';
import { type Check, isObject, listOf, shaped, whole, WORTH_OF_A_RUN } from './shape';
import { readKeptRun } from './stored';

/** The version of the shape of the file. It goes up with that shape as `RUN_FORMAT` does. */
export const EXPORT_FORMAT = 1;

/** More than a full record and a run of an hour come to, several times over. */
export const MOST_BYTES = 16_000_000;

export type ExportedRun = NonNullable<ExportFile['run']>;

const TREASURES = whole(0, 1_000_000);

const RUN: Readonly<Record<Exclude<keyof ExportedRun, 'worth'>, Check>> = {
  file: isRunFile,
  taken: TREASURES,
  treasures: TREASURES,
};
const EXPORTED_RUN = shaped(RUN, WORTH_OF_A_RUN);

const RUNS = listOf(isRecordedRun);

const FILE: Readonly<Record<keyof ExportFile, Check>> = {
  format: whole(1, 1000),
  record: (value) => RUNS(value) && (value as unknown[]).length <= RECORD_SIZE,
  run: (value) => value === null || EXPORTED_RUN(value),
};

/** Whether a value has the shape that the schema states. */
export function isExportFile(value: unknown): value is ExportFile {
  return shaped(FILE)(value);
}

/**
 * Whether a run is one that a file may carry. One of other rules or content is, for the title says
 * what is wrong with it. One that no version could take up as it is, is not.
 */
function reads(run: ExportedRun): boolean {
  const read = readRunFile(run.file);
  return read.ok || (read.refusal.reason !== 'unreadable' && read.refusal.reason !== 'format');
}

export interface Exported {
  readonly file: ExportFile;
  /** A run is saved that cannot be read, and so is not in the file. */
  readonly leftOut: boolean;
}

export function exportOf(store: Store): Exported {
  // First, for it removes what is left of a run that has ended.
  const saved = findSavedRun(store) !== null;
  const kept = saved ? readKeptRun(store) : null;
  const run = EXPORTED_RUN(kept) && reads(kept as ExportedRun) ? (kept as ExportedRun) : null;
  return {
    file: { format: EXPORT_FORMAT, record: readRecord(store), run },
    leftOut: saved && run === null,
  };
}

/** Why a file is not taken. */
export type ExportRefusal = 'tooLarge' | 'notOurs' | 'newer';

export type ExportRead =
  | { readonly ok: true; readonly file: ExportFile }
  | { readonly ok: false; readonly reason: ExportRefusal };

const refused = (reason: ExportRefusal): ExportRead => ({ ok: false, reason });

/** Whether a later version of the game says that it wrote this. */
function isNewer(value: unknown, ours: number): boolean {
  if (!isObject(value)) return false;
  const format = value['format'];
  return typeof format === 'number' && format > ours;
}

/** Reads a file that the player has chosen. It never throws. */
export async function readExport(chosen: {
  readonly size: number;
  readonly text: () => Promise<string>;
}): Promise<ExportRead> {
  if (chosen.size > MOST_BYTES) return refused('tooLarge');
  let value: unknown;
  try {
    value = JSON.parse(await chosen.text());
  } catch {
    return refused('notOurs');
  }
  // The versions before the shape: a later file may well be of another one.
  if (isNewer(value, EXPORT_FORMAT)) return refused('newer');
  const run = isObject(value) ? value['run'] : null;
  if (isObject(run) && isNewer(run['file'], RUN_FORMAT)) return refused('newer');
  if (!isExportFile(value) || (value.run !== null && !reads(value.run))) return refused('notOurs');
  return { ok: true, file: value };
}
