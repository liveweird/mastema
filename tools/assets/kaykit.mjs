// KayKit's models: the props with their atlas taken out, the characters with the clips that are shown.

import { getBounds, PropertyType } from '@gltf-transform/core';
import { prune, transformMesh } from '@gltf-transform/functions';

import { compressedGlb, keepClips } from './gltf.mjs';

/**
 * Every prop taken from the dungeon pack. What of each is solid is content: content/pieces/. One with
 * a `size` is brought to it, in metres: the pack's barrel is as large as a cart.
 */
export const PROPS = [
  { key: 'torch_mounted', id: 'kaykit-torch' },
  { key: 'candle_triple', id: 'kaykit-candles' },
  { key: 'floor_tile_large', id: 'kaykit-floor' },
  { key: 'barrel_large', id: 'kaykit-barrel', size: { across: 0.7, high: 1 } },
  { key: 'wall', id: 'kaykit-wall' },
  { key: 'wall_gated', id: 'kaykit-gate' },
  { key: 'rubble_large', id: 'kaykit-rubble' },
  { key: 'pillar_decorated', id: 'kaykit-pillar' },
];

/**
 * The characters of the adventurers' pack. The game loads those that are `drawn`. Of the others it
 * draws sculpts alone, so they stay out of assets/: the tests and the tools that fit a sculpt read
 * them in tools/assets/stock/.
 */
export const CHARACTERS = [
  { key: 'knight', id: 'knight', drawn: false },
  // The Hunter's crossbow is of this one.
  { key: 'rogue-hooded', id: 'rogue-hooded', drawn: true },
  { key: 'barbarian', id: 'barbarian', drawn: false },
];

/**
 * Brings a prop, whose nodes move nothing, to `across` metres along the wider of x and z and `high`
 * along y, about the middle of its foot.
 */
function resize(document, { across, high }) {
  const [scene] = document.getRoot().listScenes();
  const { min, max } = getBounds(scene);
  const wide = across / Math.max(max[0] - min[0], max[2] - min[2]);
  const tall = high / (max[1] - min[1]);
  const scale = [wide, 0, 0, 0, 0, tall, 0, 0, 0, 0, wide, 0, 0, 0, 0, 1];
  for (const mesh of document.getRoot().listMeshes()) transformMesh(mesh, scale);
}

/** The atlas inside a prop, and the prop without it: its material is then content, `props`. */
export async function prop(io, bytes, size) {
  const document = await io.readBinary(new Uint8Array(bytes));
  if (size) resize(document, size);
  const textures = document.getRoot().listTextures();
  if (textures.length !== 1) throw new Error('A prop carries one atlas');
  const atlas = Buffer.from(textures[0].getImage());
  textures[0].dispose();
  for (const material of document.getRoot().listMaterials()) material.setName('props');
  return { atlas, glb: await compressedGlb(io, document) };
}

/**
 * Gives a mesh a second set of UVs, for a texture that repeats all over a character. The set in the
 * file only picks a colour. Each face is seen along the axis that it faces most, in units of the
 * file, so a point shared by faces that lie along different axes becomes one point for each.
 */
function wrap(document, primitive) {
  const positions = primitive.getAttribute('POSITION');
  const corners = primitive.getIndices().getArray();
  const [found, points, uvs, indices] = [new Map(), [], [], []];
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((j) => positions.getElement(corners[i + j], []));
    const [u, v] = [b, c].map((to) => to.map((x, axis) => x - a[axis]));
    const facing = [0, 1, 2].map((x) =>
      Math.abs(u[(x + 1) % 3] * v[(x + 2) % 3] - u[(x + 2) % 3] * v[(x + 1) % 3]),
    );
    const axis = facing.indexOf(Math.max(...facing));
    [a, b, c].forEach((at, j) => {
      const key = `${corners[i + j]} ${axis}`;
      if (!found.has(key)) {
        found.set(key, points.length);
        points.push(corners[i + j]);
        uvs.push(at[axis === 0 ? 2 : 0], at[axis === 1 ? 2 : 1]);
      }
      indices.push(found.get(key));
    });
  }
  for (const name of primitive.listSemantics()) {
    const from = primitive.getAttribute(name);
    const values = new (from.getArray().constructor)(points.length * from.getElementSize());
    const to = from.clone().setArray(values);
    points.forEach((point, i) => to.setElement(i, from.getElement(point, [])));
    primitive.setAttribute(name, to);
  }
  primitive.setAttribute('TEXCOORD_1', accessor(document, 'VEC2', new Float32Array(uvs)));
  primitive.setIndices(accessor(document, 'SCALAR', new Uint16Array(indices)));
}

const accessor = (document, type, values) =>
  document
    .createAccessor()
    .setType(type)
    .setArray(values)
    .setBuffer(document.getRoot().listBuffers()[0]);

/** The row of the palette that no file uses, for the legs. */
const FREE_ROW = 3;

/**
 * Gives the plates of the legs a field of their own, in the same column. In the file they share that
 * of the helmet, and a pale helmet that shows from above would come with pale boots.
 */
function ownLegs(document) {
  for (const node of document.getRoot().listNodes()) {
    if (!/^Knight_Leg/.test(node.getName())) continue;
    for (const primitive of node.getMesh().listPrimitives()) {
      const uvs = primitive.getAttribute('TEXCOORD_0');
      for (let i = 0; i < uvs.getCount(); i++) {
        const [u, v] = uvs.getElement(i, []);
        if (Math.floor(u * 8) === 3 && Math.floor(v * 4) === 0) {
          uvs.setElement(i, [u, v + FREE_ROW / 4]);
        }
      }
    }
  }
}

/**
 * A character with all that its file has but the clips that are not named, which are most of the
 * file, and with UVs for the dirt that the game lays on it.
 */
export async function character(io, bytes, clips) {
  const document = await io.readBinary(new Uint8Array(bytes));
  keepClips(document, clips);
  // Two nodes may show one mesh.
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) wrap(document, primitive);
  }
  ownLegs(document);
  await document.transform(prune({ propertyTypes: [PropertyType.ACCESSOR], keepAttributes: true }));
  return compressedGlb(io, document);
}
