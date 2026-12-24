// `make difficulty`: the goblin is as hard as the user has asked for. The report is in reports/.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, it } from 'vitest';

import { entry, ROOMS } from '../../src/content';
import { runBatch, withBot } from './batch';
import { lineOf, reportOn } from './report';

/** Fixed seeds, so the rate moves only when the rules or the numbers do. */
const FIGHTS = 2000;
/** The band in percent. It is the user's: never widen it without asking. */
const BAND = { from: 80, to: 90 };
/** The most fights in percent that may run out of time: they say nothing of who is better. */
const MOST_TIMED_OUT = 3;

const reports = resolve(import.meta.dirname, '../../../../reports');

it('the bot wins 80 % to 90 % of its duels', async () => {
  const start = performance.now();
  const records = await runBatch(withBot(entry(ROOMS, 'duel')), FIGHTS);
  const report = reportOn('duel', 'adventurers', records);
  const seconds = (performance.now() - start) / 1000;

  mkdirSync(reports, { recursive: true });
  writeFileSync(resolve(reports, 'difficulty.json'), `${JSON.stringify(report, null, 2)}\n`);
  // The line alone, for the pull request.
  process.stdout.write(`\n${lineOf(report, seconds)}\n\n`);

  // Not the rate of the report, which is rounded.
  const rate = (100 * report.won) / report.fights;
  expect(rate).toBeGreaterThanOrEqual(BAND.from);
  expect(rate).toBeLessThanOrEqual(BAND.to);
  expect((100 * report.timedOut) / report.fights).toBeLessThanOrEqual(MOST_TIMED_OUT);
});
