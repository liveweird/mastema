// What the title says of a saved run and offers to do with it (saved-run.ts shows it). No DOM, so
// that tests run it in Node.
import { TICKS_PER_SECOND } from '@mastema/sim';

import { DEFAULT_LEVEL, type LevelName } from '../level';
import { withResume } from '../restart';
import type { RunRefusal } from '../save/read';
import type { RunFacts, SavedRun } from '../save/saved';
import { runAddress } from './start';

/** What the title offers for a saved run. */
export interface Offer {
  /** What the run is, as far as it can be told. */
  readonly line: string;
  /** Why it cannot be taken up, or `null` where it can. */
  readonly reason: string | null;
  /** The address that goes on with it. */
  readonly resume: string | null;
  /** The address that begins its dungeon again, for a run that is refused. */
  readonly again: string | null;
}

const WHY: Readonly<Record<Exclude<RunRefusal['reason'], 'checkpoint'>, string>> = {
  unreadable: 'Its save cannot be read.',
  format: 'Another version of the game saved it, in a form that this one does not read.',
  rules: 'The rules of the game have changed since it was saved.',
  generator: 'Dungeons are made differently now, so its dungeon is no longer the same.',
  content: 'The game’s content has changed since it was saved.',
};

/** Such as `4 min 12 s`. */
export function timeOf(ticks: number): string {
  const seconds = Math.floor(ticks / TICKS_PER_SECOND);
  const minutes = Math.floor(seconds / 60);
  const rest = `${String(seconds % 60)} s`;
  return minutes === 0 ? rest : `${String(minutes)} min ${rest}`;
}

/** A class or a level by its name, as the title writes it. */
export function titled(name: string): string {
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
}

/** What a line says of which run it is: the level only where it is not Normal. */
export function namesOf(playerClass: string, dungeon: number, level?: LevelName): string[] {
  const other = level === undefined || level === DEFAULT_LEVEL ? [] : [titled(level)];
  return [titled(playerClass), `Dungeon ${String(dungeon)}`, ...other];
}

export function lineOf(facts: RunFacts | null, ticks: number | null): string {
  if (!facts) return 'A saved run';
  const { playerClass, dungeon, level } = facts;
  const played = ticks === null ? [] : [`${timeOf(ticks)} played`];
  return [...namesOf(playerClass, dungeon, level), ...played].join(' · ');
}

export function offerOf(saved: SavedRun | null): Offer | null {
  if (saved === null) return null;
  if (saved.kind === 'run') {
    const { file } = saved;
    // A whole address, only to add to its query.
    const resume = new URL(withResume(`http://title/${runAddress(file)}`, true)).search;
    return { line: lineOf(file, file.ticks), reason: null, resume, again: null };
  }
  const { refusal, facts, ticks } = saved;
  const reason =
    refusal.reason === 'checkpoint'
      ? `Run again, it came out otherwise than you played it, at ${timeOf(refusal.differsAt)}.`
      : WHY[refusal.reason];
  return {
    line: lineOf(facts, ticks),
    reason,
    resume: null,
    again: facts && runAddress(facts),
  };
}
