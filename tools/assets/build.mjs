// `make assets`: fetches the sources in sources.json and builds assets/ from them. Two runs give
// the same bytes. The built files are committed, so nothing else ever needs to run this.

import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { deliveredCharacter } from './delivered.mjs';
import { fetchSource, sha256 } from './fetch.mjs';
import { createIO, pieceGlb } from './gltf.mjs';
import { interfaceFiles } from './interface.mjs';
import { character, CHARACTERS, prop, PROPS } from './kaykit.mjs';
import { licences } from './licences.mjs';
import { SCULPTS, sourceOf, TEXTURES } from './origins.mjs';
import { buildPiece, PIECES } from './pieces/index.mjs';
import { armMap, colourMap, grimAtlas, normalMap } from './textures.mjs';

const root = join(import.meta.dirname, '../..');
const assets = join(root, 'assets');
const cache = join(import.meta.dirname, '.cache');
/** The folders that this script owns: whatever it no longer makes leaves them. */
const FOLDERS = ['characters', 'pieces', 'props', 'textures', 'ui'];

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
for (const { key, id, size } of PROPS) {
  const made = await prop(io, dungeon.files[key], size);
  if (atlas && !atlas.equals(made.atlas)) throw new Error('The props carry different atlases');
  atlas = made.atlas;
  output(`props/${id}.glb`, made.glb);
}
output('textures/props/colour.webp', await grimAtlas(atlas));

const adventurers = from('kaykit-adventurers');
/** The clips that the looks name, by the model that has them. */
const clips = new Map();
const clipsByLook = new Map();
const looks = join(root, 'content/looks');
for (const file of await readdir(looks)) {
  const names = new Set();
  const look = JSON.parse(await readFile(join(looks, file), 'utf8'), (key, value) => {
    if (key === 'clip') names.add(value);
    return value;
  });
  clips.set(look.model, names.union(clips.get(look.model) ?? new Set()));
  clipsByLook.set(look.id, names);
}
const stock = [];
for (const { key, id, drawn } of CHARACTERS) {
  const path = `characters/${id}.glb`;
  const bytes = await character(io, adventurers.files[key], clips.get(id) ?? new Set());
  if (drawn) output(path, bytes);
  else stock.push({ path, bytes });
}

for (const [id, { home }] of Object.entries(SCULPTS)) {
  const rigged = await readFile(join(root, home, `${id}.glb`));
  output(`characters/${id}.glb`, await deliveredCharacter(io, rigged, clipsByLook.get(id)));
}

for (const { path, bytes } of await interfaceFiles(join(import.meta.dirname, 'ui/art'))) {
  output(path, bytes);
}

built.sort((a, b) => (a.path < b.path ? -1 : 1));
// Another hand-in can be played locally in place of a sculpt, without putting its artwork in Git
// LFS or a release. The public model and its register are always built as usual.
const local = join(import.meta.dirname, 'local');
const runtime = join(local, 'runtime');
const handIns = [
  {
    id: 'goblin-skirmisher',
    art: 'User-supplied sculpt, OpenAI concept art',
    gear: 'tools/assets/skirmisher',
    gearLicence: 'MIT (gear)',
    approved: {
      name: 'Goblin V2',
      hash: '623e05718bf8c605d75253ff410c3fc1c91a1c86d2633f9dfce42e5000598086',
    },
  },
  {
    id: 'goblin-archer',
    art: 'User-supplied sculpt and painted textures',
    approved: {
      name: 'Painted Goblin Archer',
      hash: '4d18968f2c5b292e12e82cfccf7db2b0c584d2102832ad63d5203bbe7bd595d5',
    },
  },
  {
    id: 'warrior',
    art: 'User-supplied sculpt and textures',
    gear: 'Mastema axe',
    gearLicence: 'MIT (axe)',
    approved: {
      name: 'Painted Warrior',
      hash: '9d9ea0e27e30fd3ae4eb390836965ef10478f3c4bc57ec94cec9ce0e5f5b669c',
    },
  },
  {
    id: 'rogue',
    art: 'User-supplied sculpt and textures',
    approved: {
      name: 'Painted Rogue',
      hash: 'c5607def48c7f15a40ca349a8a3dc133ac01cf3876b1b9f93f411bcc47e50fb0',
    },
  },
  {
    id: 'hunter',
    art: 'User-supplied sculpt and textures',
    approved: {
      name: 'Painted Hunter',
      hash: 'ccb8e37420bbb7a009608e155117dfbc81dcb2439247558cb3fc7af673e3a210',
    },
  },
  {
    id: 'orc-warrior',
    art: 'User-supplied sculpt and painted textures',
    approved: {
      name: 'Painted Orc Warrior',
      hash: '4e0b59e0e81177127912c6d423dafd82272f91da310eb233e0f7c816836b3e6d',
    },
  },
  {
    id: 'orc-brute',
    art: 'User-supplied sculpt and painted textures',
    approved: {
      name: 'Painted Orc Brute',
      hash: 'b38308e1de966b8b6cbc4748c00aedcbfe7833bd73f7bfe841967a958ef0cffd',
    },
  },
];
const privateFiles = new Map();
for (const { id, art, gear, gearLicence, approved } of handIns) {
  const file = `${id}.glb`;
  const input = await readFile(join(local, file)).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (!input) continue;
  const path = `characters/${file}`;
  const names = clipsByLook.get(id);
  if (!names) throw new Error(`The local ${id} has no look.`);
  const bytes = await deliveredCharacter(io, input, names);
  // A replacement can have the same filename but different rights.
  const hash = sha256(input);
  const sculpt =
    approved?.hash === hash
      ? `${approved.name} (redistribution confirmed by project owner)`
      : 'Local sculpt (redistribution unverified)';
  const source = {
    home: [`tools/assets/local/${file}`, gear, adventurers.set.home].filter(Boolean).join(' + '),
    author: `${art}, Mastema + ${adventurers.set.author}`,
    version: `${hash} + ${adventurers.set.version}`,
    licence: [sculpt, gearLicence, `${adventurers.set.licence} (rig and motions)`]
      .filter(Boolean)
      .join(', '),
  };
  privateFiles.set(path, { path, bytes, source });
}
if (privateFiles.size > 0) {
  await mkdir(join(runtime, 'characters'), { recursive: true });
  const registered = new Map(built.map((file) => [file.path, file]));
  for (const [path, file] of privateFiles) {
    await writeFile(join(runtime, path), file.bytes);
    registered.set(path, file);
    console.log(`Built local ${path} for development and private play.`);
  }
  const files = [...registered.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
  await writeFile(join(runtime, 'LICENSES.md'), licences(files, sets));
}

for (const folder of FOLDERS) await rm(join(assets, folder), { recursive: true, force: true });
for (const { path, bytes } of built) {
  await mkdir(dirname(join(assets, path)), { recursive: true });
  await writeFile(join(assets, path), bytes);
}
await writeFile(join(assets, 'LICENSES.md'), licences(built, sets));

const unshipped = join(import.meta.dirname, 'stock');
await rm(unshipped, { recursive: true, force: true });
for (const { path, bytes } of stock) {
  await mkdir(dirname(join(unshipped, path)), { recursive: true });
  await writeFile(join(unshipped, path), bytes);
}

for (const folder of FOLDERS) {
  const size = built
    .filter(({ path }) => path.startsWith(`${folder}/`))
    .reduce((sum, { bytes }) => sum + bytes.length, 0);
  console.log(`${folder}: ${(size / 1e6).toFixed(2)} MB`);
}
const total = built.reduce((sum, { bytes }) => sum + bytes.length, 0);
console.log(`assets: ${built.length} files, ${(total / 1e6).toFixed(2)} MB`);
