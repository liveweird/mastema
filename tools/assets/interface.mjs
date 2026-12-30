// Packs the pictures and fonts of the interface, all that lies in ui/art/, for assets/ui/: a PNG
// as WebP, the rest as it is. A picture that is put there comes in with no change here.

import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative, sep } from 'node:path';

import sharp from 'sharp';

/** Looked at enlarged: no ringing along the lead lines, and the alpha as it was drawn. */
const WEBP = { quality: 85, alphaQuality: 100, effort: 6, smartSubsample: true };
/** Signs, fonts and the texts of their licences. */
const COPIED = new Set(['.svg', '.woff2', '.txt']);

/** The files of assets/ui/ as `{ path, bytes }`, a path as assets/ has it. */
export async function interfaceFiles(art) {
  const entries = await readdir(art, { recursive: true, withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile() || entry.name === '.DS_Store') continue;
    const from = join(entry.parentPath, entry.name);
    const path = relative(art, from).split(sep).join('/');
    const kind = extname(path);
    if (kind === '.png') {
      const bytes = await sharp(from).webp(WEBP).toBuffer();
      files.push({ path: `ui/${path.slice(0, -kind.length)}.webp`, bytes });
    } else if (COPIED.has(kind)) {
      files.push({ path: `ui/${path}`, bytes: await readFile(from) });
    } else {
      throw new Error(`The interface has no use for ${path}`);
    }
  }
  return files;
}
