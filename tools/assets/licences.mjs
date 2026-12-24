// Writes assets/LICENSES.md: where every built file comes from.

import { sha256 } from './fetch.mjs';

/** `files` lists `{ path, bytes, source }`, a source being a set of sources.json or our own (`origins.mjs`). */
export function licences(files, sets) {
  const rows = files.map(({ path, bytes, source }) =>
    [path, source.home, source.author, source.version, source.licence, sha256(bytes)].join(' | '),
  );
  const sources = sets.flatMap((set) =>
    Object.values(set.files).map((file) =>
      [set.name, file.url, set.licence, file.sha256].join(' | '),
    ),
  );
  return [
    '# Licences of the assets',
    '',
    'Written by `make assets`. Do not edit it.',
    '',
    '## Files',
    '',
    '| File | Source | Author | Version or commit | Licence | SHA-256 |',
    '|---|---|---|---|---|---|',
    ...rows.map((row) => `| ${row} |`),
    '',
    '## Sources',
    '',
    '| Set | URL | Licence | SHA-256 |',
    '|---|---|---|---|',
    ...sources.map((row) => `| ${row} |`),
    '',
  ].join('\n');
}
