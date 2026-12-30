// A character as somebody would hand it in, with textures of its own (docs/design/asset-brief.md).
// The knight stands in with three plain pictures so a test can choose an exact colour.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import sharp from 'sharp';

import { createIO } from '../tools/assets/gltf.mjs';

const FILE = join(import.meta.dirname, '../tools/assets/stock/characters/knight.glb');

export type Colour = readonly [number, number, number];

export interface StandIn {
  /** The colour that it has all over. */
  readonly colour: Colour;
  /** The side of each picture, in pixels. */
  readonly side?: number;
  /** Leaves out the picture that says what the surfaces are made of. */
  readonly withoutSurface?: boolean;
}

const plain = async (side: number, [r, g, b]: Colour): Promise<Uint8Array> => {
  const create = { width: side, height: side, channels: 3 as const, background: { r, g, b } };
  return new Uint8Array(await sharp({ create }).png().toBuffer());
};

export async function standIn({ colour, side = 64, withoutSurface }: StandIn): Promise<Uint8Array> {
  const io = await createIO();
  const document = await io.readBinary(new Uint8Array(readFileSync(FILE)));
  const texture = async (name: string, of: Colour) =>
    document
      .createTexture(name)
      .setMimeType('image/png')
      .setImage(await plain(side, of));
  const colours = await texture('colour', colour);
  const normal = await texture('normal', [128, 128, 255]);
  const surface = withoutSurface ? null : await texture('arm', [255, 200, 0]);
  for (const material of document.getRoot().listMaterials()) {
    material
      .setBaseColorTexture(colours)
      .setNormalTexture(normal)
      .setMetallicRoughnessTexture(surface)
      .setMetallicFactor(1)
      .setRoughnessFactor(1);
  }
  return io.writeBinary(document);
}
