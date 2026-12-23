import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { Ajv } from 'ajv';
import { afterEach, describe, expect, it } from 'vitest';

const contracts = resolve(import.meta.dirname, '..');

/** Each folder of content/ and the schema that every file in it follows. */
const SCHEMA_OF = {
  'light-sources': 'light-source',
};

const ajv = new Ajv({ strict: true, allErrors: true });

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, 'utf8'));
}

const validators = new Map(
  await Promise.all(
    Object.entries(SCHEMA_OF).map(async ([folder, name]) => {
      const schema = await readJson(join(contracts, 'schemas', `${name}.schema.json`));
      return [folder, ajv.compile(schema as object)] as const;
    }),
  ),
);

/** Dot files, such as the .DS_Store that macOS leaves behind, are not content. */
async function entries(folder: string) {
  const all = await readdir(folder, { withFileTypes: true });
  return all.filter((entry) => !entry.name.startsWith('.'));
}

/** Every way the content under `root` breaks its contracts, one message each. */
async function contentProblems(root: string): Promise<string[]> {
  const problems: string[] = [];
  const found = await entries(root);

  // Git drops an empty folder, so a mapped folder that is missing counts as empty.
  for (const folder of validators.keys()) {
    if (!found.some((entry) => entry.name === folder)) {
      problems.push(`${folder}/: missing or empty folder`);
    }
  }

  for (const entry of found) {
    if (entry.name === 'package.json') continue;
    const validate = validators.get(entry.name);
    if (!entry.isDirectory() || !validate) {
      problems.push(`${entry.name}: not a folder that has a schema, see SCHEMA_OF`);
      continue;
    }

    const files = await entries(join(root, entry.name));
    if (files.length === 0) problems.push(`${entry.name}/: missing or empty folder`);

    for (const file of files) {
      const name = `${entry.name}/${file.name}`;
      if (!file.isFile() || !file.name.endsWith('.json')) {
        problems.push(`${name}: only JSON files belong here`);
      } else if (!validate(await readJson(join(root, name)))) {
        for (const { instancePath, message, params } of validate.errors ?? []) {
          problems.push(`${name}${instancePath}: ${message ?? ''} ${JSON.stringify(params)}`);
        }
      }
    }
  }
  return problems;
}

const temporary: string[] = [];

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true })));
});

/** A content folder holding `files`; a path ending in `/` is an empty folder. */
async function contentWith(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'content-'));
  temporary.push(root);
  for (const [path, text] of Object.entries(files)) {
    const target = join(root, path);
    await mkdir(path.endsWith('/') ? target : dirname(target), { recursive: true });
    if (!path.endsWith('/')) await writeFile(target, text);
  }
  return root;
}

const invalidFixture = join(import.meta.dirname, 'fixtures/invalid-light-source.json');

describe('content', () => {
  it('follows its contracts', async () => {
    expect(await contentProblems(resolve(contracts, '../content'))).toEqual([]);
  });

  it('cannot hold a negative brightness or an unknown key', async () => {
    const text = await readFile(invalidFixture, 'utf8');
    const root = await contentWith({ 'light-sources/bad.json': text });

    expect(await contentProblems(root)).toEqual([
      'light-sources/bad.json: must NOT have additional properties {"additionalProperty":"warmth"}',
      'light-sources/bad.json/brightness: must be >= 0 {"comparison":">=","limit":0}',
    ]);
  });

  it('cannot have a folder or a file that no schema covers', async () => {
    const root = await contentWith({ 'monsters/rat.json': '{}', 'loose.json': '{}' });

    expect((await contentProblems(root)).sort()).toEqual([
      'light-sources/: missing or empty folder',
      'loose.json: not a folder that has a schema, see SCHEMA_OF',
      'monsters: not a folder that has a schema, see SCHEMA_OF',
    ]);
  });

  it('cannot have an empty folder', async () => {
    const root = await contentWith({ 'light-sources/': '' });

    expect(await contentProblems(root)).toEqual(['light-sources/: missing or empty folder']);
  });
});
