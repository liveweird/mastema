// `make assets`: fetches the sources in sources.json and builds assets/ from them. Two runs give
// the same bytes. The built files are committed, so nothing else ever needs to run this.

import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { fetchSource } from './fetch.mjs';
import { createIO, pieceGlb } from './gltf.mjs';
import { character, CHARACTERS, prop, PROPS } from './kaykit.mjs';
import { licences } from './licences.mjs';
import { sourceOf, TEXTURES } from './origins.mjs';
import { buildPiece, PIECES } from './pieces/index.mjs';
import { armMap, colourMap, grimAtlas, normalMap } from './textures.mjs';

const root = join(import.meta.dirname, '../..');
const assets = join(root, 'assets');
const cache = join(import.meta.dirname, '.cache');
/** The folders that this script owns: whatever it no longer makes leaves them. */
const FOLDERS = ['characters', 'pieces', 'props', 'textures'];

const { sets } = JSON.parse(await readFile(join(import.meta.dirname, 'sources.json'), 'utf8'));

// Everything is fetched and checked before anything is built.
const fetched = new Map();
for (const set of sets) {
  const files = {};
  for (const [key, source] of Object.entries(set.files)) {
    files[key] = await fetchSource(source, cache);
  }
  fetched.set(set.name, { set, files });
}
const from = (name) => {
  const found = fetched.get(name);
  if (!found) throw new Error(`sources.json has no set ${name}`);
  return found;
};

const built = [];
const output = (path, bytes) => built.push({ path, bytes, source: sourceOf(path, sets) });

for (const [name, { set: setName, grade }] of Object.entries(TEXTURES)) {
  const { files } = from(setName);
  output(`textures/${name}/colour.webp`, await colourMap(files.colour, grade));
  output(`textures/${name}/normal.webp`, await normalMap(files.normal));
  output(`textures/${name}/arm.webp`, await armMap(files.arm));
}

const io = await createIO();
for (const piece of PIECES) {
  output(`pieces/${piece.id}.glb`, await pieceGlb(io, piece.id, buildPiece(piece)));
}

const dungeon = from('kaykit-dungeon');
let atlas;
for (const { key, id } of PROPS) {
  const made = await prop(io, dungeon.files[key]);
  if (atlas && !atlas.equals(made.atlas)) throw new Error('The props carry different atlases');
  atlas = made.atlas;
  output(`props/${id}.glb`, made.glb);
}
output('textures/props/colour.webp', await grimAtlas(atlas));

const adventurers = from('kaykit-adventurers');
/** The clips that the looks name, by the model that has them. */
const clips = new Map();
const looks = join(root, 'content/looks');
for (const file of await readdir(looks)) {
  const names = new Set();
  const look = JSON.parse(await readFile(join(looks, file), 'utf8'), (key, value) => {
    if (key === 'clip') names.add(value);
    return value;
  });
  clips.set(look.model, names.union(clips.get(look.model) ?? new Set()));
}
for (const { key, id } of CHARACTERS) {
  output(
    `characters/${id}.glb`,
    await character(io, adventurers.files[key], clips.get(id) ?? new Set()),
  );
}

built.sort((a, b) => (a.path < b.path ? -1 : 1));
for (const folder of FOLDERS) await rm(join(assets, folder), { recursive: true, force: true });
for (const { path, bytes } of built) {
  await mkdir(dirname(join(assets, path)), { recursive: true });
  await writeFile(join(assets, path), bytes);
}
await writeFile(join(assets, 'LICENSES.md'), licences(built, sets));

for (const folder of FOLDERS) {
  const size = built
    .filter(({ path }) => path.startsWith(`${folder}/`))
    .reduce((sum, { bytes }) => sum + bytes.length, 0);
  console.log(`${folder}: ${(size / 1e6).toFixed(2)} MB`);
}
const total = built.reduce((sum, { bytes }) => sum + bytes.length, 0);
console.log(`assets: ${built.length} files, ${(total / 1e6).toFixed(2)} MB`);
