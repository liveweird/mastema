// `make difficulty`: the run through the halls (`run.ts`). It is only watched: it writes its report
// into reports/difficulty/, prints a line for each row and way, and holds nothing to a band.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { it } from 'vitest';

import { DUNGEONS, entry } from '../../src/content';
import { lineOfRuns, reportRuns, rowsOf, type RunReport, runRows, type Way } from './run';

/** For each row and way, so that a share is off by 5 points at the most. */
const RUNS = 400;

const WAYS: readonly Way[] = ['face to face', 'first blow'];

const reports = resolve(import.meta.dirname, '../../../../reports/difficulty');

it('prints how far the bot gets through the halls with one health, which is only watched', async () => {
  const rows = rowsOf(entry(DUNGEONS, 'catacombs'));
  const all: RunReport[] = [];
  for (const way of WAYS) {
    let start = performance.now();
    await runRows(rows, {
      runs: RUNS,
      blow: way === 'first blow',
      done: (runs, row) => {
        const report = reportRuns(way, row.length, runs);
        all.push(report);
        process.stdout.write(`\n${lineOfRuns(report, (performance.now() - start) / 1000)}\n\n`);
        start = performance.now();
      },
    });
  }
  mkdirSync(reports, { recursive: true });
  writeFileSync(resolve(reports, 'run.json'), `${JSON.stringify(all, null, 2)}\n`);
});
