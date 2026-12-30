import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fetchSource } from '../fetch.mjs';
import { createIO } from '../gltf.mjs';

export const io = await createIO();
const sources = JSON.parse(
  readFileSync(join(import.meta.dirname, '../sources.json')),
).sets;
const original = sources.find((s) => s.name === 'kaykit-adventurers').files['barbarian'];
export const doc = await io.readBinary(
  await fetchSource(original, join(import.meta.dirname, '../.cache')),
);
export const input = (await io.read(join(import.meta.dirname, 'orc-warrior-low.glb'))).getRoot();
