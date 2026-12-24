// KayKit's models: the props with their atlas taken out, the characters as they are.

import { compressedGlb } from './gltf.mjs';

/** Every prop taken from the dungeon pack. What of each is solid is content: content/pieces/. */
export const PROPS = [
  { key: 'torch_mounted', id: 'kaykit-torch' },
  { key: 'candle_triple', id: 'kaykit-candles' },
  { key: 'floor_tile_large', id: 'kaykit-floor' },
  { key: 'barrel_large', id: 'kaykit-barrel' },
  { key: 'wall', id: 'kaykit-wall' },
  { key: 'wall_gated', id: 'kaykit-gate' },
  { key: 'rubble_large', id: 'kaykit-rubble' },
  { key: 'pillar_decorated', id: 'kaykit-pillar' },
];

export const CHARACTERS = [
  { key: 'knight', id: 'knight' },
  { key: 'rogue-hooded', id: 'rogue-hooded' },
];

/** The atlas inside a prop, and the prop without it: its material is then content, `props`. */
export async function prop(io, bytes) {
  const document = await io.readBinary(new Uint8Array(bytes));
  const textures = document.getRoot().listTextures();
  if (textures.length !== 1) throw new Error('A prop carries one atlas');
  const atlas = Buffer.from(textures[0].getImage());
  textures[0].dispose();
  for (const material of document.getRoot().listMaterials()) material.setName('props');
  return { atlas, glb: await compressedGlb(io, document) };
}

export async function character(io, bytes) {
  return compressedGlb(io, await io.readBinary(new Uint8Array(bytes)));
}
