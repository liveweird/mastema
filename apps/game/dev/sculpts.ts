import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ConfigEnv, Plugin } from 'vite';

const ids = [
  'goblin-skirmisher',
  'goblin-archer',
  'warrior',
  'rogue',
  'hunter',
  'orc-warrior',
  'orc-brute',
] as const;
type Sculpt = (typeof ids)[number];

const rowStart = (id: Sculpt) => `| characters/${id}.glb |`;
const privateRow = (rows: readonly string[], id: Sculpt): string | undefined =>
  rows.find((line) => line.startsWith(`${rowStart(id)} tools/assets/local/${id}.glb `));

export interface LocalCharacters {
  readonly models: Readonly<Partial<Record<Sculpt, string>>>;
  readonly register: string;
}

/** Private hand-ins can be played in development and in an explicit sculpt build. */
export function localCharacters(
  root: string,
  { command, mode, isPreview }: ConfigEnv,
): LocalCharacters | undefined {
  if (isPreview || (command !== 'serve' && mode !== 'sculpt')) return undefined;
  const local = join(root, 'tools/assets/local');
  const runtime = join(local, 'runtime');
  const supplied = ids.filter((id) => existsSync(join(local, `${id}.glb`)));
  if (supplied.length === 0) {
    if (mode === 'sculpt')
      throw new Error('A sculpt build needs a local rigged GLB and make assets.');
    return undefined;
  }
  const register = join(runtime, 'LICENSES.md');
  const rows = existsSync(register) ? readFileSync(register, 'utf8').split('\n') : [];
  const models: Partial<Record<Sculpt, string>> = {};
  for (const id of supplied) {
    const file = join(runtime, 'characters', `${id}.glb`);
    if (!existsSync(file) || !privateRow(rows, id)) {
      throw new Error(`The local ${id} needs a run of make assets.`);
    }
    models[id] = file;
  }
  return { models, register };
}

/** Include just the active private models in the register for the running game. */
export function localRegister(text: string, local?: LocalCharacters): string {
  if (!local) return text;
  const privateRows = readFileSync(local.register, 'utf8').split('\n');
  const rows = text.split('\n');
  for (const id of ids) {
    if (!local.models[id]) continue;
    const row = privateRow(privateRows, id);
    if (!row) throw new Error(`The local ${id} register needs a run of make assets.`);
    const current = rows.findIndex((line) => line.startsWith(rowStart(id)));
    if (current >= 0) rows[current] = row;
    else rows.splice(rows.findLastIndex((line) => line.startsWith('| characters/')) + 1, 0, row);
  }
  return rows.join('\n');
}

/** Supply optional private model URLs in place of the ordinary ones. */
export function sculptModels(root: string, local?: LocalCharacters): Plugin {
  const renderer = join(root, 'apps/game/src/render/characters');
  const urls = new Map([
    [join(renderer, 'skirmisher-url.ts'), local?.models['goblin-skirmisher']],
    [join(renderer, 'archer-url.ts'), local?.models['goblin-archer']],
    [join(renderer, 'warrior-url.ts'), local?.models.warrior],
    [join(renderer, 'rogue-url.ts'), local?.models.rogue],
    [join(renderer, 'hunter-url.ts'), local?.models.hunter],
    [join(renderer, 'orc-warrior-url.ts'), local?.models['orc-warrior']],
    [join(renderer, 'brute-url.ts'), local?.models['orc-brute']],
  ]);
  return {
    name: 'mastema-private-models',
    enforce: 'pre',
    load(id) {
      const file = urls.get(id);
      if (file) return `export { default } from ${JSON.stringify(file + '?url')};`;
    },
  };
}
