// Characters that somebody made for us, with textures of their own: docs/design/asset-brief.md says
// what such a file holds. The game draws a file so that says what its surfaces are made of.

import { PropertyType } from '@gltf-transform/core';
import { EXTTextureWebP } from '@gltf-transform/extensions';
import { prune } from '@gltf-transform/functions';
import sharp from 'sharp';

import { dull } from '../../apps/game/src/render/characters/palette.ts';
import { compressedGlb, keepClips } from './gltf.mjs';

/** The most that a side of a texture has, and what one of the glow has, which is faint. */
const SIZE = 1024;
const GLOW_SIZE = 256;

const within = (picture, side) =>
  sharp(picture.getImage()).resize(side, side, { fit: 'inside', withoutEnlargement: true });

/** The colours that the figure gives off in the dark, by the same rule as those of a palette. */
async function glowOf(colour) {
  const { data, info } = await within(colour, GLOW_SIZE)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  return sharp(dull(data), { raw: { width, height, channels } })
    .removeAlpha()
    .webp({ quality: 82, effort: 6 })
    .toBuffer();
}

/**
 * The character as the game loads it: the clips that are named and no others, its textures as WebP
 * and no larger than they need be, and the picture of its glow. Throws for one that the game could
 * not draw: with a part without a material, a material without its textures, or blending.
 */
export async function deliveredCharacter(io, bytes, clips) {
  const document = await io.readBinary(new Uint8Array(bytes));
  document.createExtension(EXTTextureWebP).setRequired(true);
  keepClips(document, clips);
  const store = (picture, webp) => picture.setImage(new Uint8Array(webp)).setMimeType('image/webp');
  const done = new Set();
  /** Works on each picture once, for materials may share one. */
  const once = async (picture, make) => {
    if (done.has(picture)) return;
    done.add(picture);
    store(picture, await make(within(picture, SIZE)));
  };
  const root = document.getRoot();
  for (const mesh of root.listMeshes()) {
    if (mesh.listPrimitives().some((primitive) => !primitive.getMaterial())) {
      throw new Error(`The mesh '${mesh.getName()}' has a part without a material`);
    }
  }
  // The edges of hair and cloth are cut out by the opacity of the colours, and another material may
  // share the picture.
  const cut = new Set(
    root
      .listMaterials()
      .filter((material) => material.getAlphaMode() === 'MASK')
      .map((material) => material.getBaseColorTexture()),
  );
  const glows = new Map();
  for (const material of root.listMaterials()) {
    if (material.getAlphaMode() === 'BLEND') {
      throw new Error(`The material '${material.getName()}' blends: cut its edges out instead`);
    }
    const colour = material.getBaseColorTexture();
    const normal = material.getNormalTexture();
    const surface = material.getMetallicRoughnessTexture();
    if (!colour || !normal || !surface) {
      throw new Error(`The material '${material.getName()}' lacks one of its three textures`);
    }
    if (!glows.has(colour)) {
      glows.set(colour, store(document.createTexture('glow'), await glowOf(colour)));
    }
    material.setEmissiveTexture(glows.get(colour)).setEmissiveFactor([1, 1, 1]);
    // The occlusion is in the red of the same picture.
    material.setOcclusionTexture(surface);
    await once(colour, (picture) =>
      (cut.has(colour) ? picture : picture.removeAlpha())
        .webp({ quality: 82, effort: 6 })
        .toBuffer(),
    );
    await once(normal, (picture) =>
      picture.removeAlpha().webp({ nearLossless: true, quality: 40, effort: 6 }).toBuffer(),
    );
    await once(surface, (picture) =>
      picture.removeAlpha().webp({ quality: 86, effort: 6 }).toBuffer(),
    );
  }
  // Drop replaced images and the samples belonging only to discarded clips.
  await document.transform(
    prune({
      propertyTypes: [PropertyType.TEXTURE, PropertyType.ACCESSOR],
      keepAttributes: true,
      keepSolidTextures: true,
    }),
  );
  return compressedGlb(io, document);
}
