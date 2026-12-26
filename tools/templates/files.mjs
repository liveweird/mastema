// The files of content/templates/ as the tool gives them: the same bytes on every run.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import prettier from 'prettier';

import { templateOf } from './kit.mjs';
import { TEMPLATES } from './rooms.mjs';

const content = join(import.meta.dirname, '../../content');

/** Where the tool writes, and owns every file. */
export const FOLDER = join(content, 'templates');

const read = async (path) => JSON.parse(await readFile(join(content, path), 'utf8'));

/** The kind of dungeon whose lattice the templates stand on. */
const KIND = 'dungeons/catacombs.json';

/** The pieces whose boxes the tool works with: the flights of a stair. */
const FLIGHTS = [1, 2, 3, 4].map((n) => `stair-flight-${String(n)}`);

export async function templateFiles() {
  const kind = await read(KIND);
  const pieces = Object.fromEntries(
    await Promise.all(FLIGHTS.map(async (id) => [id, await read(`pieces/${id}.json`)])),
  );
  return Promise.all(
    TEMPLATES.map(async (description) => {
      const file = `${description.id}.json`;
      const filepath = join(FOLDER, file);
      const options = await prettier.resolveConfig(filepath);
      const template = JSON.stringify(templateOf(description, kind, pieces));
      return { file, text: await prettier.format(template, { ...options, filepath }) };
    }),
  );
}
