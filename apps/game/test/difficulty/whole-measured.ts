// One of the watched runs through whole dungeons, as a test: its seeds, its report and its lines.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { it } from 'vitest';

import type { LevelName } from '../../src/level';
import { goWhole, lineOfWhole, reportWhole, type Way, type WholeRun } from './whole';

const reports = resolve(import.meta.dirname, '../../../../reports/difficulty');

/** Goes through the dungeons of the seeds 0 to `runs` − 1 and says what came of it. */
export function measureWhole(way: Way, runs: number, level?: LevelName): void {
  const name = level ? `${level} ${way}` : way;

  it(`prints what the bot makes of whole dungeons, ${name}, which is only watched`, async () => {
    const start = performance.now();
    const all: WholeRun[] = [];
    for (let seed = 0; seed < runs; seed++) all.push(await goWhole(seed, way, level));
    const report = reportWhole(all);
    const took = (performance.now() - start) / 1000;
    process.stdout.write(`\n${lineOfWhole(name, report, took)}\n\n`);
    mkdirSync(reports, { recursive: true });
    const file = `${name.replaceAll(' ', '-')}.json`;
    writeFileSync(resolve(reports, file), `${JSON.stringify(report, null, 2)}\n`);
  });
}
