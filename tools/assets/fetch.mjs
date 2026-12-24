// Fetches the sources into a cache and refuses whatever is not the file that sources.json names.
// A download is only ever read as data.

import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

/** The only places a source may come from. */
const HOSTS = ['dl.polyhaven.org', 'raw.githubusercontent.com'];

/** What a file of each kind begins with. */
const MAGIC = {
  '.jpg': [0xff, 0xd8, 0xff],
  '.glb': [0x67, 0x6c, 0x54, 0x46],
  '.png': [0x89, 0x50, 0x4e, 0x47],
};

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** Throws unless `bytes` are the file that `source` describes. */
export function verify(bytes, source) {
  const sum = sha256(bytes);
  if (sum !== source.sha256) {
    throw new Error(`Refused ${source.url}: SHA-256 ${sum}, sources.json says ${source.sha256}`);
  }
  if (bytes.length !== source.bytes) {
    throw new Error(`Refused ${source.url}: ${bytes.length} bytes, not ${source.bytes}`);
  }
  const kind = extname(source.url);
  const fits = MAGIC[kind]
    ? MAGIC[kind].every((value, i) => bytes[i] === value)
    : kind === '.txt' && !bytes.includes(0);
  if (!fits) throw new Error(`Refused ${source.url}: not a ${kind} file`);
}

/** How long one file may take, from the request to its last byte, in milliseconds. */
const TIMEOUT = 120_000;

/**
 * Downloads a file, giving up as soon as it is longer than it should be or takes too long. `get` is
 * `fetch`, or what a test puts in its place.
 */
export async function download({ url, bytes }, { get = fetch, timeout = TIMEOUT } = {}) {
  const { protocol, host } = new URL(url);
  if (protocol !== 'https:' || !HOSTS.includes(host)) throw new Error(`Refused ${url}: unknown host`);
  const response = await get(url, {
    redirect: 'error',
    // A plain name: a server learns nothing of who asks.
    headers: { 'user-agent': 'asset-fetcher' },
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error(`Could not fetch ${url}: HTTP ${response.status}`);
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > bytes) throw new Error(`Refused ${url}: longer than ${bytes} bytes`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** The bytes of one source, from the cache when it holds them, verified either way. */
export async function fetchSource(source, cache, get = download) {
  const path = join(cache, source.sha256 + extname(source.url));
  try {
    const kept = await readFile(path);
    verify(kept, source);
    return kept;
  } catch {
    // Missing or damaged: fetch it again.
  }
  const bytes = await get(source);
  verify(bytes, source);
  await mkdir(cache, { recursive: true });
  await writeFile(`${path}.part`, bytes);
  await rename(`${path}.part`, path);
  return bytes;
}
