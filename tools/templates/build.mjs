// `make templates`: writes content/templates/ from the descriptions in rooms.mjs. Two runs give the
// same bytes. The files are committed, and nobody edits them by hand.

import { readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { FOLDER, templateFiles } from './files.mjs';

const built = await templateFiles();
const names = new Set(built.map(({ file }) => file));
// The folder is the tool's: a template that it no longer makes leaves it.
for (const file of await readdir(FOLDER)) {
  if (!names.has(file)) await rm(join(FOLDER, file));
}
for (const { file, text } of built) await writeFile(join(FOLDER, file), text);
console.log(`templates: ${String(built.length)} files`);
