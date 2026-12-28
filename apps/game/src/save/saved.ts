// The saved run as it is found in the store: one that can be taken up, one that is refused, or none.
// No engine and no DOM, so that tests run it in Node.
import type { RunFile } from '@mastema/contracts';
import type { Recording } from '@mastema/sim';

import { CLASSES } from '../classes';
import { isKeptLevel, type LevelName } from '../level';
import type { Store } from '../store/store';
import { readRunFile, type RunRefusal } from './read';
import { hasEnded } from './record';
import { MOST_TICKS } from './run-file';
import { UINT32, whole } from './shape';
import { headOfStore, headText, readSavedRun, removeSavedRun } from './stored';

/** A saved run that can be taken up. */
export interface TakenRun {
  readonly kind: 'run';
  readonly file: RunFile;
  readonly recording: Recording;
  /** The head as the store held it, to tell whether it is still this one. */
  readonly held: string;
}

/** Whose a run is: enough to begin its dungeon again. */
export interface RunFacts {
  readonly playerClass: string;
  readonly dungeon: number;
  /** Left out, Normal. */
  readonly level?: LevelName;
}

/** A saved run that cannot be taken up, with what of it can still be told. */
export interface RefusedRun {
  readonly kind: 'refused';
  readonly refusal: RunRefusal;
  readonly facts: RunFacts | null;
  /** How long it was played. */
  readonly ticks: number | null;
}

export type SavedRun = TakenRun | RefusedRun;

const TICK = whole(1, MOST_TICKS);

function refused(head: Readonly<Record<string, unknown>>, refusal: RunRefusal): RefusedRun {
  const { playerClass, dungeon, level, ticks } = head;
  const known = typeof playerClass === 'string' && Object.hasOwn(CLASSES, playerClass);
  // Of a level that there is not, nothing can be begun again: it would be another run.
  const told = known && UINT32(dungeon) && (level === undefined || isKeptLevel(level));
  return {
    kind: 'refused',
    refusal,
    facts: told
      ? { playerClass, dungeon: dungeon as number, ...(isKeptLevel(level) && { level }) }
      : null,
    ticks: TICK(ticks) ? (ticks as number) : null,
  };
}

/**
 * The saved run, or `null` for none. It never throws. One that the record knows as ended is none,
 * and what is left of it is removed: nothing takes a dead run up.
 */
export function findSavedRun(store: Store): SavedRun | null {
  const held = headText(store);
  if (held === null) return null;
  const head = headOfStore(store) ?? {};
  const { id, differsAt } = head;
  if (typeof id === 'string' && hasEnded(store, id)) {
    removeSavedRun(store);
    return null;
  }
  const read = readRunFile(readSavedRun(store));
  if (!read.ok) return refused(head, read.refusal);
  if (TICK(differsAt)) {
    return refused(head, { reason: 'checkpoint', differsAt: differsAt as number });
  }
  return { kind: 'run', file: read.file, recording: read.recording, held };
}
