// Health is taken in one place. A second would be a way round it: the property in
// packages/sim/test/effects/ holds the run to it, and this holds the source.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

import { expect, it } from 'vitest';

const source = resolve(import.meta.dirname, '../packages/sim/src');

const files = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = join(folder, entry.name);
    return entry.isDirectory() ? files(full) : [full];
  });

/** A write to the health of a fighter: `.health =`, `-=` and the like, but no comparison. */
const WRITE = /(fighter|\))\.health\s*[-+*/]?=(?!=)/;

it('health falls only through damage()', () => {
  const writers = files(source)
    .filter((file) => WRITE.test(readFileSync(file, 'utf8')))
    .map((file) => relative(source, file).split(sep).join('/'));

  expect(writers).toEqual(['combat/damage.ts']);
});
