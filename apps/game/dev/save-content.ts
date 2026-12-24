// The part of the Vite dev server that writes a content file for the debug panel. It is no part of
// the build. It takes a request only from the game's own page, for a content file that is there, and
// only with a body that the file's schema accepts.
import { randomUUID } from 'node:crypto';
import { lstat, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';

import { Ajv } from 'ajv';
import { format, resolveConfig } from 'prettier';
import type { Plugin } from 'vite';

import { SAVE_HEADER, SAVE_PATH } from '../src/debug/save.ts';
import { patchJson } from './patch-json.ts';

export interface SaveFolders {
  /** content/. */
  readonly content: string;
  /** contracts/, for the schemas and which folder follows which. */
  readonly contracts: string;
}

export interface SaveRequest {
  readonly method: string;
  /** As it came over the wire: the path after `SAVE_PATH` is not decoded. */
  readonly url: string;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

export interface SaveAnswer {
  readonly status: number;
  readonly message: string;
}

/** Larger than any content file: a longer body is read to its end, for the answer, and refused. */
const LARGEST_BODY = 1_000_000;

/** A folder of content/ and a file in it. Nothing else can be named: no dots, slashes or `%`. */
const FILE = /^([a-z0-9-]+)\/([a-z0-9-]+\.json)$/;

/** The end of the name of a file that is being written. The server does not watch these. */
export const SAVING = '.saving';

const answer = (status: number, message: string): SaveAnswer => ({ status, message });

const readJson = async (path: string): Promise<unknown> =>
  JSON.parse(await readFile(path, 'utf8')) as unknown;

/**
 * The path of a content file that is there and is a file of its own, or `null`. A symbolic link, or
 * a folder that is one, would lead elsewhere, so its real path differs.
 */
async function existing(content: string, folder: string, name: string): Promise<string | null> {
  try {
    const path = join(await realpath(content), folder, name);
    const found = await lstat(path);
    return found.isFile() && (await realpath(path)) === path ? path : null;
  } catch {
    return null;
  }
}

/** Why the schema does not accept the value, or `null`. */
async function refusal(contracts: string, schema: string, value: unknown): Promise<string | null> {
  const ajv = new Ajv({ strict: true, allErrors: true });
  // Read anew each time, for a schema may change while the server runs.
  const validate = ajv.compile(
    (await readJson(join(contracts, 'schemas', `${schema}.schema.json`))) as object,
  );
  return validate(value) ? null : ajv.errorsText(validate.errors);
}

/** The new text of a file: laid out as it was, and then as `make format` would leave it. */
async function textFor(path: string, value: unknown): Promise<string> {
  const text = patchJson(await readFile(path, 'utf8'), value) ?? JSON.stringify(value, null, 2);
  const config = await resolveConfig(path, { editorconfig: true });
  return format(text, { ...config, filepath: path });
}

/**
 * Writes the text beside the file and then moves it over the file, so that nobody, the page that
 * reloads included, reads half of it.
 */
async function replace(path: string, text: string): Promise<void> {
  const beside = `${path}.${randomUUID()}${SAVING}`;
  try {
    await writeFile(beside, text, { flag: 'wx' });
    await rename(beside, path);
  } finally {
    // Nothing is left to remove once it has been moved.
    await rm(beside, { force: true });
  }
}

/** Answers one request to save, and writes the file if all is well. */
export function createSaveHandler({
  content,
  contracts,
}: SaveFolders): (request: SaveRequest) => Promise<SaveAnswer> {
  return async ({ method, url, headers, body }) => {
    if (method !== 'POST') return answer(405, 'Only POST saves');
    // A browser says where a request comes from and no page can change that. The header of the game
    // makes a browser ask before it lets another site send it.
    if (headers['sec-fetch-site'] !== 'same-origin' || headers[SAVE_HEADER] !== '1') {
      return answer(403, 'Only the game’s own page saves');
    }
    const [, folder, name] = FILE.exec(url.slice(SAVE_PATH.length)) ?? [];
    if (folder === undefined || name === undefined) return answer(404, 'No content file');
    const schemaOf = (await readJson(join(contracts, 'schema-of.json'))) as Record<string, string>;
    const schema = Object.hasOwn(schemaOf, folder) ? schemaOf[folder] : undefined;
    const path = schema === undefined ? null : await existing(content, folder, name);
    if (schema === undefined || path === null) return answer(404, 'No content file');
    let value: unknown;
    try {
      value = JSON.parse(body);
    } catch {
      return answer(422, 'The body is no JSON');
    }
    const why = await refusal(contracts, schema, value);
    if (why !== null) return answer(422, why);
    await replace(path, await textFor(path, value));
    return answer(200, 'Saved');
  };
}

/** The body as text, or `null` when it is too large. */
async function bodyOf(incoming: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of incoming) {
    size += (chunk as Buffer).length;
    // Read to the end all the same, so that the answer can be sent.
    if (size <= LARGEST_BODY) chunks.push(chunk as Buffer);
  }
  return size > LARGEST_BODY ? null : Buffer.concat(chunks).toString('utf8');
}

/** The handler as a step of a server: every other request goes on to `next`. */
export function createSaveMiddleware(
  folders: SaveFolders,
): (incoming: IncomingMessage, response: ServerResponse, next: () => void) => void {
  const handle = createSaveHandler(folders);
  return (incoming, response, next) => {
    const { method = '', url = '', headers } = incoming;
    if (!url.startsWith(SAVE_PATH)) {
      next();
      return;
    }
    const reply = ({ status, message }: SaveAnswer): void => {
      response.statusCode = status;
      response.setHeader('content-type', 'text/plain; charset=utf-8');
      response.end(message);
    };
    bodyOf(incoming)
      .then((body) =>
        body === null
          ? answer(413, 'Too large for a content file')
          : handle({ method, url, headers, body }),
      )
      .then(reply)
      .catch((error: unknown) => {
        reply(answer(500, error instanceof Error ? error.message : String(error)));
      });
  };
}

/** For the dev server alone. A change of content/ then reloads the page, as any change does. */
export function saveContent(folders: SaveFolders): Plugin {
  return {
    name: 'mastema:save-content',
    apply: 'serve',
    config: () => ({ server: { watch: { ignored: [`**/*${SAVING}`] } } }),
    configureServer: (server) => {
      server.middlewares.use(createSaveMiddleware(folders));
    },
  };
}
