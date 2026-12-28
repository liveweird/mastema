// What "Your runs" says (runs.ts shows it). No DOM, so that tests run it in Node.
import type { RecordedRun, RunFile, RunRecord } from '@mastema/contracts';

import { CLASSES } from '../classes';
import { treasureWords } from '../hud/treasure-words';
import { keptLevel, type LevelName } from '../level';
import type { ExportRefusal } from '../save/export-file';
import type { Imported } from '../save/import';
import { beganAt } from '../save/record';
import { lineOf, namesOf, timeOf } from './offer';

const OUTCOMES: Readonly<Record<RecordedRun['outcome'], string>> = {
  escaped: 'Escaped',
  died: 'Died',
  givenUp: 'Given up',
};

/** Such as `28 Dec 2026`, the day where the player is. */
function dayOf(began: string): string {
  const day = new Date(beganAt({ began }));
  return day.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export interface RunLine {
  /** Such as `Rogue · Dungeon 7 · Escaped`. */
  readonly name: string;
  /** Its treasure, how long it was, and its day. */
  readonly rest: string;
  /** What "Again" begins, or `null` where there is no such class. */
  readonly again: {
    readonly dungeon: number;
    readonly playerClass: string;
    readonly level?: LevelName;
  } | null;
}

function runLineOf(run: RecordedRun): RunLine {
  const { playerClass, dungeon, level, outcome, treasures, ticks, began } = run;
  const name = [...namesOf(playerClass, dungeon, level), OUTCOMES[outcome]];
  const treasure = treasures > 0 ? [treasureWords(run)] : [];
  return {
    name: name.join(' · '),
    rest: [...treasure, timeOf(ticks), dayOf(began)].join(' · '),
    again: Object.hasOwn(CLASSES, playerClass)
      ? { dungeon, playerClass, ...keptLevel(level) }
      : null,
  };
}

/** The latest first. */
export function linesOf(record: RunRecord): RunLine[] {
  return [...record]
    .reverse()
    .sort((a, b) => beganAt(b) - beganAt(a))
    .map(runLineOf);
}

export function summaryOf(record: RunRecord): string {
  if (record.length === 0) return 'No run has ended yet.';
  const count = (of: RecordedRun['outcome']): string =>
    String(record.filter(({ outcome }) => outcome === of).length);
  return `You escaped from ${count('escaped')} and died in ${count('died')}.`;
}

/** A saved run in the question of an import, told from another of its dungeon by its day. */
export function savedLineOf(file: RunFile): string {
  return `${lineOf(file, file.ticks)} · begun ${dayOf(file.began)}`;
}

export function exportName(now: Date): string {
  const two = (part: number): string => String(part).padStart(2, '0');
  const day = [now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())].join('-');
  return `mastema-${day}.json`;
}

/** Why nothing was taken in. */
export const WHY_NOT: Readonly<Record<ExportRefusal | 'full', string>> = {
  tooLarge: 'That file is too large to be one of this game. Nothing was changed.',
  notOurs: 'That is not a file that this game exported, or it is broken. Nothing was changed.',
  newer: 'A newer version of the game wrote that file. Nothing was changed.',
  full: 'This browser has no room for it. Nothing was changed.',
};

export function exportedLine(name: string, leftOut: boolean): string {
  const written = `Exported as ${name}.`;
  return leftOut ? `${written} The saved run cannot be read, so it is not in it.` : written;
}

/** What is said where the question of an import is left without a choice. */
export const CANCELLED = 'Nothing was imported.';

/** What an import did. `refused` says that the run it brought cannot be taken up. */
export function importedLine({ added, run, endedHere }: Imported, refused: boolean): string {
  const came = added > 0 ? [`${String(added)} ${added === 1 ? 'run' : 'runs'}`] : [];
  if (run === 'taken') {
    came.push(refused ? 'a saved run that cannot be taken up' : 'a run to continue');
  }
  const said = [came.length > 0 ? `Imported ${came.join(', and ')}.` : 'Nothing new came in.'];
  if (run === 'kept') said.push('The run saved here stays.');
  if (run === 'ended') said.push('The saved run of the file has ended, so it was not taken.');
  if (endedHere) said.push('The run saved here had ended, so it is gone.');
  return said.join(' ');
}
