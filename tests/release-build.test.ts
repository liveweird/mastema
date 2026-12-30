// The build that a release holds: it runs from any folder of a server, and brings its licences.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { licenceFiles } from '../tools/release/licences.mjs';

const root = join(import.meta.dirname, '..');

let out: string;
/** Every file of the build, by its path in it. */
let files: string[];

const read = (file: string): string => readFileSync(join(out, file), 'utf8');

beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), 'mastema-build-'));
  // As `npm run build` does, but into a folder of its own, and with maps that name the sources.
  execFileSync(
    process.execPath,
    [
      join(root, 'node_modules/vite/bin/vite.js'),
      'build',
      '--outDir',
      out,
      '--emptyOutDir',
      '--sourcemap',
      '--logLevel',
      'error',
    ],
    { cwd: join(root, 'apps/game'), env: { ...process.env, NODE_ENV: 'production' } },
  );
  files = readdirSync(out, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(out.length + 1));
});

afterAll(() => {
  rmSync(out, { recursive: true, force: true });
});

describe('the build', () => {
  it('names every address in index.html from where the page is', () => {
    const addresses = [
      ...read('index.html').matchAll(/(?:src|href)="([^"]*)"|url\(([^)]*)\)/g),
    ].map((found) => found[1] ?? found[2] ?? '');

    expect(addresses.filter((address) => address.startsWith('./assets/'))).not.toEqual([]);
    expect(addresses.filter((address) => /^["']?\/|^[a-z]+:\/\//.test(address))).toEqual([]);
  });

  it('names none of its files from the root in its scripts', () => {
    // The address that the debug panel saves to is no file of the build: the dev server answers
    // it, and the build's Save button is off.
    const scripts = files.filter((file) => file.endsWith('.js'));

    expect(scripts.some((file) => /\.glb["'`]/.test(read(file)))).toBe(true);
    expect(scripts.filter((file) => /["'`]\/assets\//.test(read(file)))).toEqual([]);
  });

  it('shows the title without the simulation or the engine', () => {
    const atOnce = [...read('index.html').matchAll(/"\.\/(assets\/[^"]+\.js)"/g)].map(
      (found) => found[1] ?? '',
    );
    // A helper of Vite's own has no map.
    const sources = atOnce
      .filter((file) => files.includes(`${file}.map`))
      .flatMap((file) => (JSON.parse(read(`${file}.map`)) as { sources: string[] }).sources);

    expect(sources.some((source) => source.endsWith('src/page/title.ts'))).toBe(true);
    expect(
      sources.filter((source) => /packages\/sim\/|node_modules\/(playcanvas|jolt)/.test(source)),
    ).toEqual([]);
  });

  it('names none of its files from the root in its stylesheets', () => {
    const sheets = files.filter((file) => file.endsWith('.css'));

    expect(sheets).not.toEqual([]);
    expect(sheets.filter((file) => /url\(["']?(\/|[a-z]+:\/\/)/.test(read(file)))).toEqual([]);
  });

  it('carries the text of the licence of each font that it ships', () => {
    const fonts = join(root, 'tools/assets/ui/art/font');
    const texts = readdirSync(fonts).filter((file) => file.endsWith('.txt'));

    expect(files.filter((file) => file.endsWith('.woff2'))).not.toEqual([]);
    expect(texts).not.toEqual([]);
    for (const text of texts) {
      expect(read('FONT-LICENSES.txt')).toContain(readFileSync(join(fonts, text), 'utf8').trim());
    }
  });

  it('holds the licences', () => {
    for (const { name, text } of licenceFiles(root)) expect(read(name)).toBe(text);
  });

  it('takes from node_modules only what the licences name', () => {
    const sources = files
      .filter((file) => file.endsWith('.map'))
      .flatMap((file) => (JSON.parse(read(file)) as { sources: string[] }).sources);
    const bundled = sources.flatMap(
      (source) => /.*node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(source)?.[1] ?? [],
    );
    const named = [...read('THIRD-PARTY-LICENSES.txt').matchAll(/^== (\S+) \S+ ==$/gm)].map(
      (found) => found[1],
    );

    expect([...new Set(bundled)].sort()).toEqual(named.sort());
  });
});
