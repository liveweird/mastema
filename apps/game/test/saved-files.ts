// Runs as the tests of export and import make them up: of the right shape, and never played.
import type { ExportFile, RecordedRun, RunFile } from '@mastema/contracts';
import { GENERATOR_VERSION } from '@mastema/dungeon-gen';
import { RULES_VERSION } from '@mastema/sim';

import { KIND } from '../src/dungeon';
import { EXPORT_FORMAT, type ExportedRun } from '../src/save/export-file';
import { RUN_FORMAT } from '../src/save/run-file';

export const BEGAN = '2026-12-28T12:00:00.000Z';

/** A time so many minutes after the first. */
export const at = (minutes: number): string =>
  new Date(Date.UTC(2026, 11, 1) + minutes * 60_000).toISOString();

/** A run of the record that began so many minutes after the first. */
export function ended(id: string, minutes = 0, more: Partial<RecordedRun> = {}): RecordedRun {
  return {
    id,
    playerClass: 'rogue',
    dungeon: 7,
    outcome: 'died',
    taken: 1,
    treasures: 3,
    ticks: 900,
    began: at(minutes),
    ...more,
  };
}

/** A file of a run that reads well. Its content is not that of the game, so it is not taken up. */
export function runFile(id: string, ticks = 900, more: Partial<RunFile> = {}): RunFile {
  return {
    format: RUN_FORMAT,
    build: 'test',
    rulesVersion: RULES_VERSION,
    generatorVersion: GENERATOR_VERSION,
    kind: KIND,
    dungeon: 3,
    seed: 3,
    playerClass: 'warrior',
    fingerprint: 1,
    ticks,
    commands: [`first of ${id}`, `second of ${id}`],
    checkpoints: [{ tick: ticks, hash: 1 }],
    id,
    began: BEGAN,
    ...more,
  };
}

export function savedRun(id: string, ticks = 900, more: Partial<RunFile> = {}): ExportedRun {
  return { file: runFile(id, ticks, more), taken: 1, treasures: 2 };
}

export function exportFile(
  record: readonly RecordedRun[] = [],
  run: ExportedRun | null = null,
): ExportFile {
  return { format: EXPORT_FORMAT, record: [...record], run };
}
