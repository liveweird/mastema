// What one content file names in another. The schemas cannot check this.
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { Character, Room } from '../src';

const content = resolve(import.meta.dirname, '../../content');

/** Folder, then file name without `.json`, then what the file holds. */
type Content = Record<string, Record<string, unknown>>;

/** Every name that stands for nothing, and every file that is not named after its id. */
function referenceProblems(files: Content): string[] {
  const problems: string[] = [];
  const known = (folder: string, id: string, where: string): void => {
    if (!Object.hasOwn(files[folder] ?? {}, id)) {
      problems.push(`${where}: names '${id}', which ${folder}/ does not have`);
    }
  };
  for (const [folder, byName] of Object.entries(files)) {
    for (const [name, value] of Object.entries(byName)) {
      const { id } = value as { id?: unknown };
      if (id !== name) problems.push(`${folder}/${name}.json: its id is '${String(id)}'`);
    }
  }
  for (const [name, value] of Object.entries(files['characters'] ?? {})) {
    for (const skill of (value as Character).skills) {
      known('skills', skill, `characters/${name}.json`);
    }
  }
  for (const [name, value] of Object.entries(files['rooms'] ?? {})) {
    const { lights, spawns } = value as Room;
    for (const { source } of lights) known('light-sources', source, `rooms/${name}.json`);
    for (const { character, personality } of spawns) {
      known('characters', character, `rooms/${name}.json`);
      known('personalities', personality, `rooms/${name}.json`);
    }
  }
  return problems;
}

async function readContent(): Promise<Content> {
  const files: Content = {};
  for (const folder of await readdir(content, { withFileTypes: true })) {
    if (!folder.isDirectory() || folder.name === 'node_modules') continue;
    const byName: Record<string, unknown> = {};
    for (const file of await readdir(join(content, folder.name))) {
      if (!file.endsWith('.json')) continue;
      const text = await readFile(join(content, folder.name, file), 'utf8');
      byName[file.slice(0, -'.json'.length)] = JSON.parse(text);
    }
    files[folder.name] = byName;
  }
  return files;
}

describe('the names in content', () => {
  it('all stand for something, and every file is named after its id', async () => {
    expect(referenceProblems(await readContent())).toEqual([]);
  });

  it('would be caught standing for nothing', () => {
    const broken: Content = {
      characters: { rat: { id: 'mouse', skills: ['bite'] } },
      rooms: {
        cellar: {
          id: 'cellar',
          lights: [{ source: 'candle' }],
          spawns: [{ character: 'cat', personality: 'constructor' }],
        },
      },
    };

    expect(referenceProblems(broken)).toEqual([
      "characters/rat.json: its id is 'mouse'",
      "characters/rat.json: names 'bite', which skills/ does not have",
      "rooms/cellar.json: names 'candle', which light-sources/ does not have",
      "rooms/cellar.json: names 'cat', which characters/ does not have",
      "rooms/cellar.json: names 'constructor', which personalities/ does not have",
    ]);
  });
});
