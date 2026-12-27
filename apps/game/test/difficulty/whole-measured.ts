// One of the two watched runs through whole dungeons, as a test: its seeds, its report and its lines.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { it } from 'vitest';

import { goWhole, lineOfWhole, reportWhole, type WholeRun } from './whole';

const reports = resolve(import.meta.dirname, '../../../../reports/difficulty');

/** Goes through the dungeons of the seeds 0 to `runs` − 1 and says what came of it. */
export function measureWhole(way: Parameters<typeof goWhole>[1], runs: number): void {
  it(`prints what the bot makes of whole dungeons, ${way}, which is only watched`, async () => {
    const start = performance.now();
    const all: WholeRun[] = [];
    for (let seed = 0; seed < runs; seed++) all.push(await goWhole(seed, way));
    const report = reportWhole(all);
    const took = (performance.now() - start) / 1000;
    process.stdout.write(`\n${lineOfWhole(way, report, took)}\n\n`);
    mkdirSync(reports, { recursive: true });
    const file = `${way.replaceAll(' ', '-')}.json`;
    writeFileSync(resolve(reports, file), `${JSON.stringify(report, null, 2)}\n`);
  });
}
