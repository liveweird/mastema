// What "Your runs" says (`src/page/run-lines.ts`).
import { describe, expect, it } from 'vitest';

import {
  exportedLine,
  exportName,
  importedLine,
  linesOf,
  savedLineOf,
  summaryOf,
} from '../src/page/run-lines';
import type { Imported } from '../src/save/import';
import { ended, runFile } from './saved-files';

describe('the list of runs', () => {
  it('has the latest first, each with all that is said of it', () => {
    const lines = linesOf([
      ended('a', 0, { outcome: 'escaped', taken: 2, ticks: 60 * 252 }),
      ended('b', 60 * 24 * 40, { playerClass: 'hunter', outcome: 'givenUp', ticks: 60 * 59 }),
      ended('c', 60, { playerClass: 'warrior', dungeon: 0, treasures: 0, taken: 0 }),
    ]);

    expect(lines.map(({ name, rest }) => [name, rest])).toEqual([
      ['Hunter · Dungeon 7 · Given up', 'Treasure 1 of 3 · 59 s · 10 Jan 2027'],
      ['Warrior · Dungeon 0 · Died', '15 s · 1 Dec 2026'],
      ['Rogue · Dungeon 7 · Escaped', 'Treasure 2 of 3 · 4 min 12 s · 1 Dec 2026'],
    ]);
    expect(lines[0]?.again).toEqual({ dungeon: 7, playerClass: 'hunter' });
  });

  it('names what the treasure he took was worth, and no worth of 0 or of an older run', () => {
    const lines = linesOf([
      ended('a', 0, { taken: 2, worth: 350 }),
      ended('b', 1, { taken: 0, worth: 0 }),
      ended('c', 2),
    ]);

    expect(lines.map(({ rest }) => rest.split(' · ')[0])).toEqual([
      'Treasure 1 of 3',
      'Treasure 0 of 3',
      'Treasure 2 of 3, worth 350',
    ]);
  });

  it('offers no dungeon again for a class that there is not', () => {
    expect(linesOf([ended('a', 0, { playerClass: 'bard' })])[0]?.again).toBeNull();
  });

  it('says how many he escaped from and how many he died in', () => {
    const record = [
      ended('a', 0, { outcome: 'escaped' }),
      ended('b', 1, { outcome: 'died' }),
      ended('c', 2, { outcome: 'died' }),
      ended('d', 3, { outcome: 'givenUp' }),
    ];

    expect(summaryOf(record)).toBe('You escaped from 1 and died in 2.');
    expect(summaryOf([])).toBe('No run has ended yet.');
  });

  it('tells a saved run by the day it began', () => {
    expect(savedLineOf(runFile('a', 60 * 90))).toBe(
      'Warrior · Dungeon 3 · 1 min 30 s played · begun 28 Dec 2026',
    );
  });
});

describe('an export', () => {
  it('is named by its day', () => {
    expect(exportName(new Date(2027, 0, 5, 23, 59))).toBe('mastema-2027-01-05.json');
  });

  it('says so, and where the saved run is not in it', () => {
    expect(exportedLine('m.json', false)).toBe('Exported as m.json.');
    expect(exportedLine('m.json', true)).toBe(
      'Exported as m.json. The saved run cannot be read, so it is not in it.',
    );
  });
});

describe('what came in', () => {
  const nothing: Imported = { kind: 'done', added: 0, run: 'none', endedHere: false };

  it.each<[Partial<Imported>, boolean, string]>([
    [{}, false, 'Nothing new came in.'],
    [{ added: 1 }, false, 'Imported 1 run.'],
    [{ added: 12, run: 'taken' }, false, 'Imported 12 runs, and a run to continue.'],
    [{ run: 'taken' }, false, 'Imported a run to continue.'],
    [{ run: 'taken' }, true, 'Imported a saved run that cannot be taken up.'],
    [{ run: 'kept' }, false, 'Nothing new came in. The run saved here stays.'],
    [
      { added: 2, run: 'ended' },
      false,
      'Imported 2 runs. The saved run of the file has ended, so it was not taken.',
    ],
    [
      { added: 1, endedHere: true },
      false,
      'Imported 1 run. The run saved here had ended, so it is gone.',
    ],
  ])('is said of %o', (result, refused, line) => {
    expect(importedLine({ ...nothing, ...result }, refused)).toBe(line);
  });
});
