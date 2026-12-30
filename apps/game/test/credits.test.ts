// Who the credits name (`src/page/authors.ts`), and the licence files that they link to.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { licenceFiles } from '../../../tools/release/licences.mjs';
import { licences } from '../dev/licences';
import { authorsOf } from '../src/page/authors';

const root = resolve(import.meta.dirname, '../../..');
const written = readFileSync(resolve(root, 'assets/LICENSES.md'), 'utf8');

/** The third cell of each row of a file, read apart from the code under test. */
const everyAuthor = [...written.matchAll(/^\| \S+\/\S+ \| [^|]+ \| ([^|]+) \|/gm)].map((row) =>
  (row[1] ?? '').trim(),
);

describe('the authors of the assets', () => {
  it('are all that assets/LICENSES.md names, each once', () => {
    const names = authorsOf(written).map(({ name }) => name);

    expect(everyAuthor.length).toBeGreaterThan(50);
    expect([...names].sort()).toEqual([...new Set(everyAuthor)].sort());
  });

  it('come each with what they made and under which licences', () => {
    const authors = authorsOf(written);

    expect(authors).toContainEqual({
      name: 'Kay Lousberg',
      made: ['characters', 'props', 'textures'],
      licences: ['CC0-1.0'],
    });
    expect(authors).toContainEqual({
      name: 'The Texturina Project Authors',
      made: ['fonts'],
      licences: ['SIL OFL 1.1'],
    });
    expect(authors.find(({ name }) => name === 'Mastema')?.made).toEqual(['interface', 'pieces']);
    for (const { made, licences: under } of authors) {
      expect(made).not.toEqual([]);
      expect(under).not.toEqual([]);
    }
  });
});

interface Answer {
  setHeader: (name: string, value: string) => void;
  end: (text: string) => void;
}

/** What the plugin answers `path` with on the dev server, or `null` where it passes it on. */
function served(path: string): string | null {
  type Middleware = (request: { url: string }, answer: Answer, next: () => void) => void;
  let handle: Middleware | undefined;
  const plugin = licences(root);
  const configure = plugin.configureServer as (server: unknown) => void;
  configure({
    middlewares: {
      use: (middleware: Middleware) => {
        handle = middleware;
      },
    },
  });
  let text: string | null = null;
  handle?.(
    { url: path },
    {
      setHeader: () => undefined,
      end: (body) => {
        text = body;
      },
    },
    () => undefined,
  );
  return text;
}

describe('the licence files', () => {
  it('are served by the dev server too, under the names that the build gives them', () => {
    for (const { name, text } of licenceFiles(root)) expect(served(`/${name}`)).toBe(text);
  });

  it('leave every other address to the dev server', () => {
    expect(served('/index.html')).toBeNull();
  });
});
