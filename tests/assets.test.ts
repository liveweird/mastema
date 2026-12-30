// What may lie under assets/, and what `make assets` may fetch.
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, relative, sep } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { download, fetchSource, sha256, verify, type Source } from '../tools/assets/fetch.mjs';
import { licences } from '../tools/assets/licences.mjs';
import { sourceOf, type SourceSet } from '../tools/assets/origins.mjs';

const root = join(import.meta.dirname, '..');
const assets = join(root, 'assets');
const { sets } = JSON.parse(readFileSync(join(root, 'tools/assets/sources.json'), 'utf8')) as {
  sets: SourceSet[];
};

/** Everything under assets/ together, the register aside. */
const BUDGET = 25_000_000;
/** And of that, the pictures and fonts of the interface (docs/design/ui.md). */
const UI_BUDGET = 600_000;

/** What a file of each kind begins with. */
const STARTS: Record<string, readonly [number, string][]> = {
  '.glb': [[0, 'glTF']],
  '.webp': [
    [0, 'RIFF'],
    [8, 'WEBP'],
  ],
  '.svg': [[0, '<svg']],
  '.woff2': [[0, 'wOF2']],
  // The licence of a font, which begins with whose it is.
  '.txt': [[0, 'Copyright']],
};

const POINTER = 'version https://git-lfs.github.com/spec/';

/** The files of the register: path to the columns of its row. */
function registered(register: string): Map<string, string[]> {
  const table = register.split('## Files')[1]?.split('## Sources')[0] ?? '';
  const rows = table
    .split('\n')
    .filter((line) => line.startsWith('| ') && !line.startsWith('| File '))
    .map((line) => line.slice(2, -2).split(' | '));
  return new Map(rows.map(([path = '', ...rest]) => [path, rest]));
}

/** Everything that is wrong with a set of asset files and their register. */
function problemsOf(files: ReadonlyMap<string, Buffer>, register: string): string[] {
  const problems: string[] = [];
  const listed = registered(register);
  let total = 0;
  for (const [path, bytes] of files) {
    total += bytes.length;
    if (bytes.subarray(0, POINTER.length).toString() === POINTER) {
      problems.push(`${path} is a Git LFS pointer: run \`git lfs pull\``);
      continue;
    }
    const starts = STARTS[extname(path)];
    if (!starts) problems.push(`${path} is of a kind that assets/ does not hold`);
    else if (
      starts.some(([at, text]) => bytes.subarray(at, at + text.length).toString() !== text)
    ) {
      problems.push(`${path} is not a ${extname(path)} file`);
    }
    const row = listed.get(path);
    if (!row) {
      problems.push(`${path} is missing from LICENSES.md`);
      continue;
    }
    const [source, author, version, licence, sum] = row;
    if (!source || !author || !version || !licence) {
      problems.push(`${path} lacks its source, author, version or licence`);
    }
    if (sum !== sha256(bytes)) problems.push(`${path} does not have the SHA-256 registered for it`);
  }
  for (const path of listed.keys()) {
    if (!files.has(path)) problems.push(`${path} is in LICENSES.md and not under assets/`);
  }
  if (total >= BUDGET) problems.push(`assets/ holds ${String(total)} bytes, over the budget`);
  return problems;
}

/** The files under a folder, by their paths from it. */
function filesUnder(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== '.DS_Store')
    .map((entry) => relative(folder, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();
}

function assetFiles(): Map<string, Buffer> {
  return new Map(
    filesUnder(assets)
      .filter((name) => name !== 'LICENSES.md')
      .map((name) => [name, readFileSync(join(assets, name))]),
  );
}

describe('assets/', () => {
  it('holds only what is registered, whole and within 25 MB', () => {
    const files = assetFiles();
    expect(files.size).toBeGreaterThan(30);
    expect(problemsOf(files, readFileSync(join(assets, 'LICENSES.md'), 'utf8'))).toEqual([]);
  });

  // Every row, with its source, author, version and licence, and the table of the sources.
  it('has the register that sources.json and our own scripts give', () => {
    const files = [...assetFiles()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([path, bytes]) => ({ path, bytes, source: sourceOf(path, sets) }));
    expect(readFileSync(join(assets, 'LICENSES.md'), 'utf8')).toBe(licences(files, sets));
  });

  it('holds in ui/ what tools/assets/ui/art holds, its PNGs as WebP and the rest as it is', () => {
    const from = join(root, 'tools/assets/ui/art');
    const art = filesUnder(from);
    const made = art.map((name) => name.replace(/\.png$/, '.webp')).sort();
    const copied = art.filter((name) => !name.endsWith('.png'));

    expect(filesUnder(join(assets, 'ui'))).toEqual(made);
    expect(
      copied.filter(
        (name) => !readFileSync(join(assets, 'ui', name)).equals(readFileSync(join(from, name))),
      ),
      'run make assets',
    ).toEqual([]);
  });

  it('holds no more than 600,000 bytes of the interface', () => {
    const size = filesUnder(join(assets, 'ui')).reduce(
      (sum, name) => sum + readFileSync(join(assets, 'ui', name)).length,
      0,
    );

    expect(size).toBeLessThanOrEqual(UI_BUDGET);
  });

  it('keeps GLB, WebP and WOFF2 files in Git LFS', () => {
    const attributes = readFileSync(join(root, '.gitattributes'), 'utf8');
    for (const kind of ['glb', 'webp', 'woff2']) {
      expect(attributes).toContain(`assets/**/*.${kind} filter=lfs diff=lfs merge=lfs -text`);
    }
  });
});

describe('the rules for assets', () => {
  const model = Buffer.from('glTF and the rest');
  const register = (path: string, bytes: Buffer) =>
    [
      '## Files',
      '| File | Source | Author | Version or commit | Licence | SHA-256 |',
      `| ${path} | home | someone | 1 | CC0-1.0 | ${sha256(bytes)} |`,
    ].join('\n');
  const check = (path: string, bytes: Buffer, text = register(path, bytes)) =>
    problemsOf(new Map([[path, bytes]]), text);

  it('accept a registered model', () => {
    expect(check('pieces/a.glb', model)).toEqual([]);
  });

  it('name a file that LICENSES.md leaves out', () => {
    expect(check('pieces/a.glb', model, '## Files\n')).toEqual([
      'pieces/a.glb is missing from LICENSES.md',
    ]);
  });

  it('name a registered file that is gone', () => {
    expect(problemsOf(new Map(), register('pieces/a.glb', model))).toEqual([
      'pieces/a.glb is in LICENSES.md and not under assets/',
    ]);
  });

  it('refuse a file that is not the registered one', () => {
    const other = Buffer.from('glTF and another');
    expect(check('pieces/a.glb', other, register('pieces/a.glb', model))).toEqual([
      'pieces/a.glb does not have the SHA-256 registered for it',
    ]);
  });

  it('refuse a row without a licence', () => {
    const text = register('pieces/a.glb', model).replace('CC0-1.0', '');
    expect(check('pieces/a.glb', model, text)).toEqual([
      'pieces/a.glb lacks its source, author, version or licence',
    ]);
  });

  it('say how to mend a Git LFS pointer', () => {
    const pointer = Buffer.from(`${POINTER}v1\noid sha256:0\nsize 3\n`);
    expect(check('pieces/a.glb', pointer)).toEqual([
      'pieces/a.glb is a Git LFS pointer: run `git lfs pull`',
    ]);
  });

  it('know a sign, a font and its licence by how they begin', () => {
    expect(check('ui/sign/a.svg', Buffer.from('<svg/>'))).toEqual([]);
    expect(check('ui/font/a.woff2', Buffer.from('wOF2 and the rest'))).toEqual([]);
    expect(check('ui/font/OFL-a.txt', Buffer.from('Copyright someone'))).toEqual([]);
    expect(check('ui/font/a.woff2', model)).toEqual(['ui/font/a.woff2 is not a .woff2 file']);
  });

  it('refuse a file of the wrong kind', () => {
    expect(check('textures/a.webp', model)).toEqual(['textures/a.webp is not a .webp file']);
    expect(check('a.png', model)).toEqual(['a.png is of a kind that assets/ does not hold']);
    // What a piece is belongs in content/.
    expect(check('pieces/a.json', model)).toEqual([
      'pieces/a.json is of a kind that assets/ does not hold',
    ]);
  });

  it('hold the budget', () => {
    const heavy = Buffer.concat([model, Buffer.alloc(BUDGET)]);
    expect(check('pieces/a.glb', heavy)).toEqual([
      `assets/ holds ${String(heavy.length)} bytes, over the budget`,
    ]);
  });
});

describe('the sources', () => {
  it('each name an author, a free licence and a checksum, pinned to a commit on GitHub', () => {
    for (const set of sets) {
      expect(set.author, set.name).not.toBe('');
      expect(set.licence, set.name).toBe('CC0-1.0');
      for (const { url, sha256: sum, bytes } of Object.values(set.files)) {
        expect(url).toMatch(/^https:\/\//);
        expect(sum).toMatch(/^[0-9a-f]{64}$/);
        expect(bytes).toBeGreaterThan(0);
        if (url.includes('githubusercontent')) expect(url).toContain(`/${set.version}/`);
      }
    }
  });
});

describe('fetching a source', () => {
  const cache = mkdtempSync(join(tmpdir(), 'assets-'));
  afterAll(() => {
    rmSync(cache, { recursive: true, force: true });
  });

  const good = Buffer.from('glTF as promised');
  const source: Source = {
    url: 'https://raw.githubusercontent.com/a/b/model.glb',
    sha256: sha256(good),
    bytes: good.length,
  };
  const bad = Buffer.from('glTF not as said');

  it('refuses a file with another checksum, and keeps nothing of it', async () => {
    await expect(fetchSource(source, cache, () => Promise.resolve(bad))).rejects.toThrow(
      /Refused .*SHA-256/,
    );
    expect(readdirSync(cache)).toEqual([]);
  });

  it('refuses another length or another kind of file', () => {
    expect(() => {
      verify(good, { ...source, bytes: 3 });
    }).toThrow(/bytes, not 3/);
    const text = Buffer.from('<html>');
    expect(() => {
      verify(text, { ...source, sha256: sha256(text), bytes: text.length });
    }).toThrow(/not a \.glb file/);
  });

  it('keeps a verified file, and fetches again one that was damaged in the cache', async () => {
    let fetches = 0;
    const get = () => {
      fetches++;
      return Promise.resolve(good);
    };
    await fetchSource(source, cache, get);
    await fetchSource(source, cache, get);
    expect(fetches).toBe(1);
    writeFileSync(join(cache, `${source.sha256}.glb`), bad);
    expect(await fetchSource(source, cache, get)).toEqual(good);
    expect(fetches).toBe(2);
  });

  it('goes to no other host, and never without TLS', async () => {
    for (const url of ['https://example.org/a.glb', 'http://dl.polyhaven.org/a.glb']) {
      await expect(download({ ...source, url })).rejects.toThrow(/unknown host/);
    }
  });
});

describe('downloading', () => {
  const body = Buffer.from('glTF as promised');
  const asked: { path: string; agent: string | undefined }[] = [];
  const server = createServer(({ url = '', headers }, response) => {
    asked.push({ path: url, agent: headers['user-agent'] });
    if (url === '/moved') response.writeHead(302, { location: '/whole' }).end();
    else if (url === '/gone') response.writeHead(404).end();
    else if (url === '/whole') response.end(body);
    // The two others send a beginning and never end.
    else response.write(body);
  });
  let port = 0;
  beforeAll(async () => {
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    ({ port } = server.address() as AddressInfo);
  });
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  // The real `fetch` with the real options, sent to the server here instead of GitHub.
  const get: typeof fetch = (url, options) => {
    if (typeof url !== 'string') throw new Error('download asks with a string');
    return fetch(`http://127.0.0.1:${String(port)}${new URL(url).pathname}`, options);
  };
  const file = (path: string, bytes = body.length, timeout?: number) =>
    download(
      { url: `https://raw.githubusercontent.com${path}`, sha256: sha256(body), bytes },
      timeout === undefined ? { get } : { get, timeout },
    );

  it('gives the file, and says no more of itself than that it fetches assets', async () => {
    expect(await file('/whole')).toEqual(body);
    expect(asked.at(-1)).toEqual({ path: '/whole', agent: 'asset-fetcher' });
  });

  it('gives up as soon as a file is longer than it should be', async () => {
    await expect(file('/endless', 3)).rejects.toThrow(/longer than 3 bytes/);
  });

  it('follows no redirect', async () => {
    asked.length = 0;
    await expect(file('/moved')).rejects.toThrow('fetch failed');
    expect(asked.map(({ path }) => path)).toEqual(['/moved']);
  });

  it('reports an HTTP error', async () => {
    await expect(file('/gone')).rejects.toThrow(/HTTP 404/);
  });

  it('does not wait for ever for the rest of a file', async () => {
    await expect(file('/stalled', 1000, 200)).rejects.toThrow(/timeout/);
  });
});
