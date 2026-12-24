// KayKit's models: the props with their atlas taken out, the characters as they are.

import { compressedGlb } from './gltf.mjs';

/** A box from its two corners, given as x, y and z ranges. */
const box = ([x0, x1], [y0, y1], [z0, z1]) => ({ min: [x0, y0, z0], max: [x1, y1, z1] });

/** A KayKit wall is 4 m wide: a plinth and a coping 1 m deep, and a thinner face between them. */
const wall = [
  box([-2.05, 2.05], [-0.05, 0.4], [-0.5, 0.5]),
  box([-2.05, 2.05], [0.35, 3.3], [-0.3, 0.3]),
  box([-2.05, 2.05], [3.25, 4.05], [-0.5, 0.5]),
];
/** The window of the gate: a sill and posts, six bars and four rails that light passes between. */
const gate = [
  box([-2.05, 2.05], [-0.05, 0.55], [-0.5, 0.5]),
  box([-1.65, 1.65], [0.5, 0.76], [-0.2, 0.2]),
  box([-2.05, -1.6], [0.5, 3.05], [-0.3, 0.3]),
  box([1.6, 2.05], [0.5, 3.05], [-0.3, 0.3]),
  box([-2.05, 2.05], [2.9, 4.05], [-0.5, 0.5]),
  ...[-1.25, -0.75, -0.25, 0.25, 0.75, 1.25].map((x) =>
    box([x - 0.06, x + 0.06], [0.71, 2.95], [-0.07, 0.07]),
  ),
  ...[1.04, 1.54, 2.04, 2.54].map((y) => box([-1.81, 1.81], [y, y + 0.11], [-0.06, 0.06])),
  // Stones that lie in four heaps on the sill.
  box([-1.54, -1.18], [0.71, 0.85], [-0.23, -0.02]),
  box([-0.94, -0.26], [0.71, 0.86], [-0.07, 0.24]),
  box([0.21, 0.57], [0.71, 0.85], [-0.02, 0.23]),
  box([1.08, 1.27], [0.71, 0.84], [-0.22, -0.02]),
];
/**
 * A square pillar with a shield on its front and two swords crossed behind it. The shield is 1.2 m
 * wide; the crossguards and grips that reach past it have small boxes of their own.
 */
const pillar = [
  box([-0.75, 0.75], [-0.05, 0.6], [-0.75, 0.75]),
  box([-0.55, 0.55], [0.55, 3.25], [-0.55, 0.55]),
  box([-0.75, 0.75], [3.15, 4.02], [-0.75, 0.75]),
  box([-0.45, 0.45], [0.95, 3.2], [0.5, 0.76]),
  box([-0.65, 0.65], [1.28, 2.8], [0.5, 0.87]),
  box([-0.87, -0.6], [2.2, 2.77], [0.52, 0.68]),
  box([0.6, 0.87], [2.2, 2.77], [0.52, 0.68]),
  box([-1.12, -0.82], [2.55, 2.95], [0.53, 0.67]),
  box([0.82, 1.12], [2.55, 2.95], [0.53, 0.67]),
  box([-0.45, 0.45], [3.45, 3.75], [0.55, 0.96]),
];
/** A long heap, 8 m by 3.2 m, highest in the middle. */
const rubble = [
  box([-4.08, 4.07], [-0.05, 0.4], [-1.6, 1.61]),
  box([-3.62, -2.95], [0.35, 1.98], [-0.87, 0.88]),
  box([-3, -1.77], [0.35, 3.4], [-1.05, 1.33]),
  box([-1.82, 1.82], [0.35, 3.52], [-1.54, 1.5]),
  box([1.77, 3.02], [0.35, 2.93], [-1.33, 1.05]),
  box([2.97, 3.62], [0.35, 1.88], [-0.87, 0.78]),
];

/** Every prop taken from the dungeon pack, with the boxes that belong to it. */
export const PROPS = [
  { key: 'torch_mounted', id: 'kaykit-torch', fades: false, boxes: [] },
  { key: 'candle_triple', id: 'kaykit-candles', fades: false, boxes: [] },
  { key: 'floor_tile_large', id: 'kaykit-floor', fades: false, boxes: [] },
  {
    key: 'barrel_large',
    id: 'kaykit-barrel',
    fades: false,
    boxes: [box([-0.9, 0.9], [-0.05, 2], [-0.9, 0.9])],
  },
  { key: 'wall', id: 'kaykit-wall', fades: true, boxes: wall },
  { key: 'wall_gated', id: 'kaykit-gate', fades: true, boxes: gate },
  { key: 'rubble_large', id: 'kaykit-rubble', fades: true, boxes: rubble },
  { key: 'pillar_decorated', id: 'kaykit-pillar', fades: true, boxes: pillar },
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
