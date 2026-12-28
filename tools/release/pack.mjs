// Packs the built game into one folder of the release's name, in a zip of that name.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { zipOf } from './zip.mjs';

/** What the Finder leaves in a folder that it has shown. */
const LITTER = '.DS_Store';

/** Writes `<out>/<name>.zip` with all of `dist` under `<name>/`, and returns its path. */
export function pack(dist, out, name, date) {
  const entries = readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== LITTER)
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
    .map((file) => ({
      name: [name, ...relative(dist, file).split(sep)].join('/'),
      data: readFileSync(file),
    }));
  mkdirSync(out, { recursive: true });
  const zip = join(out, `${name}.zip`);
  writeFileSync(zip, zipOf(entries, date));
  return zip;
}
