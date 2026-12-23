// Generates one TypeScript file in src/generated/ from each JSON Schema in schemas/.
//   --write  writes the files (`make contracts`)
//   --check  compares them in memory and writes nothing (`make check`)
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { compile } from 'json-schema-to-typescript';

const SUFFIX = '.schema.json';
const root = resolve(import.meta.dirname, '..');
const schemas = join(root, 'schemas');
const generated = join(root, 'src/generated');

const mode = process.argv[2];
if (mode !== '--write' && mode !== '--check') {
  console.error('Usage: node contracts/scripts/generate.mjs --write|--check');
  process.exit(1);
}

/** The names in a folder, without dot files. A folder that is not there has none. */
async function names(folder) {
  const found = await readdir(folder).catch(() => []);
  return found.filter((name) => !name.startsWith('.'));
}

const expected = new Map();
for (const file of await names(schemas)) {
  if (!file.endsWith(SUFFIX)) throw new Error(`schemas/${file} is not named *${SUFFIX}`);
  const name = file.slice(0, -SUFFIX.length);
  const schema = JSON.parse(await readFile(join(schemas, file), 'utf8'));
  const types = await compile(schema, name, {
    bannerComment: `// Generated from schemas/${file} by \`make contracts\`. Do not edit.`,
    cwd: schemas,
    style: { printWidth: 100, singleQuote: true, trailingComma: 'all' },
  });
  expected.set(`${name}.ts`, types);
}

// Files left behind by a schema that has been removed or renamed.
const orphans = (await names(generated)).filter((file) => !expected.has(file));

if (mode === '--write') {
  await mkdir(generated, { recursive: true });
  for (const file of orphans) await rm(join(generated, file));
  for (const [file, types] of expected) await writeFile(join(generated, file), types);
} else {
  const stale = [...orphans];
  for (const [file, types] of expected) {
    const current = await readFile(join(generated, file), 'utf8').catch(() => undefined);
    if (current !== types) stale.push(file);
  }
  if (stale.length > 0) {
    console.error(
      `Contract types are out of date: ${stale.join(', ')} in contracts/src/generated/.`,
    );
    console.error('Run `make contracts` and commit the result.');
    process.exit(1);
  }
}
