// The test that measures one kind of fight: it writes the report into reports/difficulty/, prints
// its line and, for a gated kind, holds the rate to its band.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, it } from 'vitest';

import { type Kind, runKind } from './kinds';
import { classLineOf, lineOf, reportOn } from './report';

/** The most fights in percent that may run out of time: they say nothing of who is better. */
const MOST_TIMED_OUT = 3;

const reports = resolve(import.meta.dirname, '../../../../reports/difficulty');

export function measure(kind: Kind): void {
  const { name, band, gated, as } = kind;
  const aim = `the bot wins ${String(band.from)} % to ${String(band.to)} % of ${name}`;

  it(gated ? aim : `${aim}, which is only watched`, async () => {
    const start = performance.now();
    const records = await runKind(kind);
    const report = reportOn(name, 'adventurers', records);
    const seconds = (performance.now() - start) / 1000;

    mkdirSync(reports, { recursive: true });
    writeFileSync(resolve(reports, `${name}.json`), `${JSON.stringify(report, null, 2)}\n`);
    // The line alone, for the pull request.
    // The Warrior's line stays as it was; another class's says more.
    const line = as
      ? classLineOf(report, records, seconds, !gated)
      : lineOf(report, seconds, !gated);
    process.stdout.write(`\n${line}\n\n`);
    if (!gated) return;

    // Not the rate of the report, which is rounded.
    const rate = (100 * report.won) / report.fights;
    expect(rate).toBeGreaterThanOrEqual(band.from);
    expect(rate).toBeLessThanOrEqual(band.to);
    expect((100 * report.timedOut) / report.fights).toBeLessThanOrEqual(MOST_TIMED_OUT);
  });
}
