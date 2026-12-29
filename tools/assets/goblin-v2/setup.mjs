// Regenerate the same uncompressed skirmisher skeleton and gear as make assets.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Mat4, Vec3 } from 'playcanvas';

import { fetchSource } from '../fetch.mjs';
import { createIO } from '../gltf.mjs';
import { skirmisher } from '../skirmisher/index.mjs';

export const dir = 'reports/goblin-v2/';
const here = import.meta.dirname;
const { sets } = JSON.parse(readFileSync(join(here, '../sources.json'), 'utf8'));
const adventurers = sets.find((set) => set.name === 'kaykit-adventurers');
const original = await fetchSource(adventurers.files['rogue-hooded'], join(here, '../.cache'));
export const io = await createIO();
export const rig = await io.readBinary(await skirmisher(io, original));
export const root = rig.getRoot();
export const src = (await io.read(join(here, 'goblin-v2-low.glb'))).getRoot();
// The look stretches and tilts individual bones. These are its skin matrices at idle time zero.
export const pose = JSON.parse(readFileSync(join(here, 'pose.json'), 'utf8'));
const skin = root.listSkins()[0];
export const world = {},
  bones = {};
export const project = (m, v) => m.transformPoint(new Vec3(...v)).toArray();
for (const [i, j] of skin.listJoints().entries()) {
  const name = j.getName(),
    inv = new Mat4().set(skin.getInverseBindMatrices().getElement(i, []));

  bones[name] = i;
  world[name] = new Mat4().set(pose[name]).mul(inv.invert());
}
// Preserve atlas seams in the output but share adjacency and skin weights across them.
export const uv = [],
  I = [],
  map = [],
  vert = [],
  next = [],
  parts = [];
for (const m of src.listMeshes().slice(0, 2)) {
  const part = m.listPrimitives()[0],
    p = part.getAttribute('POSITION'),
    start = map.length,
    index = new Map();
  for (let i = 0; i < p.getCount(); i++) {
    const v = p.getElement(i, []),
      key = v.join();
    if (!index.has(key)) {
      index.set(key, vert.length);
      vert.push(v);
      next.push(new Set());
      parts.push(m.getName());
    }
    uv.push(part.getAttribute('TEXCOORD_0').getElement(i, []));
    map.push(index.get(key));
  }
  for (const id of part.getIndices().getArray()) I.push(start + id);
}
for (let j = 0; j < I.length; j++) {
  const a = map[I[j]],
    b = map[I[j % 3 === 2 ? j - 2 : j + 1]];
  next[a].add(b);
  next[b].add(a);
}
export function groups(fn) {
  const left = new Set(vert.map((v, i) => (fn(...v, i) ? i : -1)));
  left.delete(-1);
  const all = [];
  while (left.size) {
    const first = left.values().next().value;
    const g = new Set([first]);
    left.delete(first);
    for (const i of g) for (const k of next[i]) if (left.delete(k)) g.add(k);
    all.push([...g]);
  }
  return all.sort((a, b) => b.length - a.length);
}
