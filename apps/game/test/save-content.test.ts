import {
  cp,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { format, resolveConfig } from 'prettier';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { patchJson } from '../dev/patch-json';
import {
  createSaveHandler,
  createSaveMiddleware,
  saveContent,
  type SaveRequest,
  SAVING,
} from '../dev/save-content';
import { CONTENT, entry } from '../src/content';
import { createPanelModel } from '../src/debug/model';
import { saveChanged, SAVE_HEADER, SAVE_PATH } from '../src/debug/save';
import { SCHEMAS } from '../src/debug/schemas';
import { tryDraft } from '../src/debug/trial';

const repo = resolve(import.meta.dirname, '../../..');
const contracts = join(repo, 'contracts');
const FILES = ['skills/cleave.json', 'skills/shield-bash.json', 'feel/standard.json'];

let folder = '';
let content = '';

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'save-'));
  content = join(folder, 'content');
  // The formatter reads its settings from the folders above the file, as `make format` does.
  await cp(join(repo, '.prettierrc.json'), join(folder, '.prettierrc.json'));
  for (const path of FILES) {
    await mkdir(dirname(join(content, path)), { recursive: true });
    await cp(join(repo, 'content', path), join(content, path));
  }
});

afterEach(async () => {
  await rm(folder, { recursive: true });
});

const read = (path: string): Promise<string> => readFile(join(content, path), 'utf8');

const OWN_PAGE = { 'sec-fetch-site': 'same-origin', [SAVE_HEADER]: '1' };

const cleave = entry(CONTENT.skills, 'cleave');
const slower = JSON.stringify({ ...cleave, windup: 0.6 });

function save(over: Partial<SaveRequest> = {}) {
  return createSaveHandler({ content, contracts })({
    method: 'POST',
    url: `${SAVE_PATH}skills/cleave.json`,
    headers: OWN_PAGE,
    body: slower,
    ...over,
  });
}

const untouched = async (): Promise<void> => {
  for (const path of FILES) {
    expect(await read(path)).toBe(await readFile(join(repo, 'content', path), 'utf8'));
  }
};

describe('the save handler', () => {
  it('writes a valid file, changing only what differs', async () => {
    const before = await read('skills/cleave.json');

    const answer = await save();

    expect(answer.status).toBe(200);
    expect(await read('skills/cleave.json')).toBe(before.replace('"windup": 0.4', '"windup": 0.6'));
  });

  it('moves the new text over the file, so that nobody reads half of it', async () => {
    const path = join(content, 'skills/cleave.json');
    const before = await stat(path);

    await save();

    expect((await stat(path)).ino).not.toBe(before.ino);
    expect((await readdir(join(content, 'skills'))).sort()).toEqual([
      'cleave.json',
      'shield-bash.json',
    ]);
  });

  it.each(FILES)('leaves %s exactly as `make format` would', async (path) => {
    const before = await read(path);

    const answer = await save({
      url: `${SAVE_PATH}${path}`,
      // Written without any layout, as a browser might send it.
      body: JSON.stringify(JSON.parse(before)),
    });
    const written = await read(path);

    expect(answer.status).toBe(200);
    expect(written).toBe(before);
    const file = join(content, path);
    const config = await resolveConfig(file, { editorconfig: true });
    expect(await format(written, { ...config, filepath: file })).toBe(written);
  });

  it('formats a file whose shape has changed as a whole', async () => {
    const answer = await save({
      body: JSON.stringify({ ...cleave, aim: { kind: 'circle', radius: 1, range: 2 } }),
    });
    const written = await read('skills/cleave.json');

    expect(answer.status).toBe(200);
    expect(JSON.parse(written)).toMatchObject({ aim: { kind: 'circle', radius: 1, range: 2 } });
    const file = join(content, 'skills/cleave.json');
    const config = await resolveConfig(file, { editorconfig: true });
    expect(await format(written, { ...config, filepath: file })).toBe(written);
  });

  it.each([
    ['another site', { 'sec-fetch-site': 'cross-site', [SAVE_HEADER]: '1' }],
    ['a sibling site', { 'sec-fetch-site': 'same-site', [SAVE_HEADER]: '1' }],
    ['the address bar', { 'sec-fetch-site': 'none', [SAVE_HEADER]: '1' }],
    ['a client that does not say', { [SAVE_HEADER]: '1' }],
    ['a request without the header of the game', { 'sec-fetch-site': 'same-origin' }],
  ])('refuses %s', async (_name, headers) => {
    expect((await save({ headers })).status).toBe(403);
    await untouched();
  });

  it('takes nothing but POST', async () => {
    expect((await save({ method: 'GET' })).status).toBe(405);
    await untouched();
  });

  it.each([
    '../secret.json',
    'skills/../../secret.json',
    'skills/..%2f..%2fsecret.json',
    '%2e%2e/secret.json',
    'skills%2fcleave.json',
    '..\\secret.json',
    '/etc/passwd',
    'skills/cleave.json/../../../secret.json',
    'skills/deeper/cleave.json',
    'cleave.json',
    'skills/cleave.json?x=1',
  ])('refuses the path %s', async (path) => {
    await writeFile(join(folder, 'secret.json'), slower);

    const answer = await save({ url: `${SAVE_PATH}${path}` });

    expect(answer.status).toBe(404);
    expect(await readFile(join(folder, 'secret.json'), 'utf8')).toBe(slower);
    await untouched();
  });

  it('refuses a symbolic link that leads out of content/', async () => {
    const outside = join(folder, 'outside.json');
    await writeFile(outside, '{}\n');
    await symlink(outside, join(content, 'skills/linked.json'));

    const answer = await save({ url: `${SAVE_PATH}skills/linked.json` });

    expect(answer.status).toBe(404);
    expect(await readFile(outside, 'utf8')).toBe('{}\n');
  });

  it('refuses a folder that is a symbolic link', async () => {
    const outside = join(folder, 'elsewhere');
    await mkdir(outside);
    await writeFile(join(outside, 'cleave.json'), '{}\n');
    await rm(join(content, 'skills'), { recursive: true });
    await symlink(outside, join(content, 'skills'));

    expect((await save()).status).toBe(404);
    expect(await readFile(join(outside, 'cleave.json'), 'utf8')).toBe('{}\n');
  });

  it('refuses a new file', async () => {
    const answer = await save({ url: `${SAVE_PATH}skills/whirlwind.json` });

    expect(answer.status).toBe(404);
    await expect(read('skills/whirlwind.json')).rejects.toThrow('ENOENT');
  });

  it('refuses a folder that has no schema', async () => {
    await mkdir(join(content, 'monsters'));
    await writeFile(join(content, 'monsters/rat.json'), '{}\n');

    expect((await save({ url: `${SAVE_PATH}monsters/rat.json` })).status).toBe(404);
    expect(await read('monsters/rat.json')).toBe('{}\n');
  });

  it.each([
    ['a number beyond its bounds', JSON.stringify({ ...cleave, windup: 100 })],
    ['a key too many', JSON.stringify({ ...cleave, mana: 1 })],
    ['a key too few', JSON.stringify({ id: 'cleave' })],
    ['what is no JSON', '{"id":'],
  ])('refuses %s', async (_name, body) => {
    const answer = await save({ body });

    expect(answer.status).toBe(422);
    expect(answer.message).not.toBe('');
    await untouched();
  });
});

/** Sends a request whose path goes over the wire as it is written. */
function send(
  port: number,
  path: string,
  headers: Record<string, string>,
  body: string,
): Promise<number> {
  return new Promise((done, failed) => {
    const sent = request({ port, host: '127.0.0.1', method: 'POST', path, headers }, (answer) => {
      answer.resume();
      answer.on('end', () => {
        done(answer.statusCode ?? 0);
      });
    });
    sent.on('error', failed);
    sent.end(body);
  });
}

describe('the save plugin in a server', () => {
  async function serving<T>(use: (port: number) => Promise<T>): Promise<T> {
    const middleware = createSaveMiddleware({ content, contracts });
    const server = createServer((incoming, answer) => {
      middleware(incoming, answer, () => {
        answer.statusCode = 299;
        answer.end();
      });
    });
    await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
    try {
      return await use((server.address() as AddressInfo).port);
    } finally {
      server.close();
    }
  }

  it('saves what the panel sends, and leaves every other request alone', async () => {
    const [saved, other, encoded, huge] = await serving(async (port) => [
      await send(port, `${SAVE_PATH}skills/cleave.json`, OWN_PAGE, slower),
      await send(port, '/src/main.ts', OWN_PAGE, slower),
      await send(port, `${SAVE_PATH}skills/..%2f..%2fsecret.json`, OWN_PAGE, slower),
      await send(port, `${SAVE_PATH}skills/cleave.json`, OWN_PAGE, ' '.repeat(1_100_000)),
    ]);

    expect([saved, other, encoded, huge]).toEqual([200, 299, 404, 413]);
    expect(await read('skills/cleave.json')).toContain('"windup": 0.6,');
  });

  it('takes the changed files of the panel, as the panel sends them', async () => {
    const sections = createPanelModel({ content: structuredClone(CONTENT), schemas: SCHEMAS });
    const changed = sections
      .flatMap(({ files }) => files)
      .find((file) => file.path === 'skills/cleave.json');
    const windup = changed?.fields.find((field) => field.label === 'windup');
    if (windup?.kind !== 'number') throw new Error('Cleave has no windup');
    windup.write(0.6);

    const saved = await serving((port) =>
      saveChanged(sections, tryDraft, (url, init) =>
        fetch(`http://127.0.0.1:${String(port)}${url}`, {
          ...init,
          // What a browser adds by itself on the game's own page.
          headers: { ...(init.headers as Record<string, string>), 'sec-fetch-site': 'same-origin' },
        }),
      ),
    );

    expect(saved).toEqual(['skills/cleave.json']);
    expect(changed?.changed()).toBe(false);
    expect(await read('skills/cleave.json')).toContain('"windup": 0.6,');
  });

  it('tells the panel why a file was not saved, and keeps it as changed', async () => {
    const sections = createPanelModel({ content: structuredClone(CONTENT), schemas: SCHEMAS });
    const dash = sections
      .flatMap(({ files }) => files)
      .find((file) => file.path === 'skills/overhead-smash.json');
    const windup = dash?.fields.find((field) => field.label === 'windup');
    if (windup?.kind !== 'number') throw new Error('The Smash has no windup');
    windup.write(1);

    const refused = serving((port) =>
      saveChanged(sections, tryDraft, (url, init) =>
        fetch(`http://127.0.0.1:${String(port)}${url}`, init),
      ),
    );

    await expect(refused).rejects.toThrow('skills/overhead-smash.json');
    expect(dash?.changed()).toBe(true);
  });
});

describe('the dev server', () => {
  it('does not watch the file that is being written', () => {
    const { config } = saveContent({ content, contracts });
    if (typeof config !== 'function') throw new Error('The plugin configures nothing');

    expect(Reflect.apply(config, undefined, [])).toEqual({
      server: { watch: { ignored: [`**/*${SAVING}`] } },
    });
  });
});

describe('before anything is sent, the draft', () => {
  const panel = () => createPanelModel({ content: structuredClone(CONTENT), schemas: SCHEMAS });
  type Sections = ReturnType<typeof panel>;

  /** Writes a number of a file of the panel, by the labels that lead to it. */
  function write(sections: Sections, path: string, labels: string[], value: number): void {
    const file = sections.flatMap(({ files }) => files).find((each) => each.path === path);
    let fields = file?.fields ?? [];
    for (const [at, label] of labels.entries()) {
      const field = fields.find((each) => each.label === label);
      if (field?.kind === 'group') fields = field.fields;
      else if (field && at === labels.length - 1) field.write(value);
      else throw new Error(`${path} has no ${labels.join('.')}`);
    }
  }

  async function refusedToSend(sections: Sections, reason: RegExp): Promise<void> {
    let sent = 0;
    const saving = saveChanged(sections, tryDraft, () => {
      sent += 1;
      return Promise.resolve(new Response('Saved'));
    });

    await expect(saving).rejects.toThrow(reason);
    expect(sent).toBe(0);
  }

  it('of what is in content/ now makes a fight in every room', async () => {
    await expect(tryDraft(panel())).resolves.toBeUndefined();
  });

  it('is refused when a level would start the player with more than he can carry', async () => {
    const sections = panel();
    write(sections, 'items/healing-potion.json', ['most'], 1);

    await refusedToSend(sections, /Nobody can carry so many/);
  });

  it('is refused when two bodies would start inside each other', async () => {
    const sections = panel();
    write(sections, 'characters/warrior.json', ['radius'], 2);

    await refusedToSend(sections, /^\w[\w-]*: Character \d has no room/);
  });

  it('is refused when a cone would be turned inside out', async () => {
    const sections = panel();
    write(sections, 'light-sources/shaft.json', ['shape', 'inner'], 89);
    write(sections, 'light-sources/shaft.json', ['shape', 'outer'], 2);

    await refusedToSend(sections, /inner angle under its outer/);
  });

  it('is tried with what only a reload would bring, such as a room', async () => {
    const sections = panel();
    write(sections, 'rooms/practice.json', ['spawns', '1', 'position', 'x'], 1);

    await refusedToSend(sections, /^practice: Character \d has no room/);
  });

  it('is tried with every fight, whose spawns no room holds', async () => {
    const sections = panel();
    write(sections, 'fights/two-skirmishers.json', ['spawns', '2', 'position', 'x'], -4);
    write(sections, 'fights/two-skirmishers.json', ['spawns', '2', 'position', 'z'], -3.5);

    await refusedToSend(sections, /^two-skirmishers: Character 2 has no room/);
  });

  it('is not tried when nothing has changed', async () => {
    let tried = 0;

    const saved = await saveChanged(panel(), () => {
      tried += 1;
      return Promise.resolve();
    });

    expect([saved, tried]).toEqual([[], 0]);
  });
});

describe('patching a JSON file', () => {
  const text = '{\n  "a": { "b": [1, 2.50], "c": "x" },\n  "d": true\n}\n';

  it('changes only the values that differ', () => {
    expect(patchJson(text, { a: { b: [1, 3], c: 'y' }, d: false })).toBe(
      '{\n  "a": { "b": [1, 3], "c": "y" },\n  "d": false\n}\n',
    );
  });

  it('leaves a number that is written another way but says the same', () => {
    expect(patchJson(text, { a: { b: [1, 2.5], c: 'x' }, d: true })).toBe(text);
  });

  it.each([
    ['a key less', { a: { b: [1, 2.5], c: 'x' } }],
    ['a key more', { a: { b: [1, 2.5], c: 'x' }, d: true, e: 1 }],
    ['another key', { a: { b: [1, 2.5], c: 'x' }, e: true }],
    ['a longer list', { a: { b: [1, 2.5, 3], c: 'x' }, d: true }],
    ['an object for a number', { a: { b: [1, {}], c: 'x' }, d: true }],
    ['a list for an object', { a: [], d: true }],
  ])('gives up on %s', (_name, value) => {
    expect(patchJson(text, value)).toBeNull();
  });
});
