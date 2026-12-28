// What `tools/assets/delivered.mjs` makes of a character that is handed in with its own textures.
import type { Document } from '@gltf-transform/core';
import sharp from 'sharp';
import { expect, it } from 'vitest';

import { deliveredCharacter } from '../tools/assets/delivered.mjs';
import { createIO } from '../tools/assets/gltf.mjs';
import { standIn } from './stand-in';

const VIOLET = [200, 40, 220] as const;

it('keeps the clips that are named, and makes its textures small, with a picture of its glow', async () => {
  const io = await createIO();
  const file = await standIn({ colour: VIOLET, side: 1500 });

  const built = await deliveredCharacter(io, file, new Set(['Idle', 'Death_A']));

  const root = (await io.readBinary(new Uint8Array(built))).getRoot();
  expect(root.listTextures()).toHaveLength(4);
  expect(
    root
      .listAnimations()
      .map((clip) => clip.getName())
      .sort(),
  ).toEqual(['Death_A', 'Idle']);
  const [material] = root.listMaterials();
  const pictures = [
    material?.getBaseColorTexture(),
    material?.getNormalTexture(),
    material?.getMetallicRoughnessTexture(),
    material?.getEmissiveTexture(),
  ];
  expect(pictures.map((each) => each?.getMimeType())).toEqual(Array(4).fill('image/webp'));
  expect(pictures.map((each) => each?.getSize()?.[0])).toEqual([1024, 1024, 1024, 256]);
  expect(material?.getOcclusionTexture()).toBe(pictures[2]);
  // The same violet, but no brighter than a dull skin.
  const glow = await sharp(pictures[3]?.getImage() ?? undefined).stats();
  const [r = 0, g = 0, b = 0] = glow.channels.map(({ mean }) => mean);
  expect(r).toBeLessThan(VIOLET[0] - 20);
  expect(r / b).toBeCloseTo(VIOLET[0] / VIOLET[2], 1);
  expect(g).toBeLessThan(r / 2);
});

it('refuses one that lacks a texture, or a clip that a look names', async () => {
  const io = await createIO();
  const colour = VIOLET;

  await expect(
    deliveredCharacter(io, await standIn({ colour, withoutSurface: true }), new Set(['Idle'])),
  ).rejects.toThrow('lacks one of its three textures');
  await expect(
    deliveredCharacter(io, await standIn({ colour }), new Set(['Somersault'])),
  ).rejects.toThrow('no clip Somersault');
});

/** The stand-in after a change to it, as a file again. */
async function changed(change: (document: Document) => void): Promise<Uint8Array> {
  const io = await createIO();
  const document = await io.readBinary(await standIn({ colour: VIOLET }));
  change(document);
  return io.writeBinary(document);
}

it('keeps the opacity of a picture that cuts out edges, though a solid material shares it', async () => {
  const io = await createIO();
  const cut = await sharp({
    create: { width: 8, height: 8, channels: 4, background: { r: 200, g: 40, b: 220, alpha: 0 } },
  })
    .png()
    .toBuffer();
  const file = await changed((document) => {
    const [solid] = document.getRoot().listMaterials();
    solid?.getBaseColorTexture()?.setImage(new Uint8Array(cut));
    const hair = solid?.clone().setAlphaMode('MASK');
    const [mesh] = document.getRoot().listMeshes();
    mesh?.listPrimitives()[0]?.setMaterial(hair ?? null);
  });

  const built = await deliveredCharacter(io, file, new Set(['Idle']));

  const materials = (await io.readBinary(new Uint8Array(built))).getRoot().listMaterials();
  expect(materials.map((material) => material.getAlphaMode()).sort()).toEqual(['MASK', 'OPAQUE']);
  for (const material of materials) {
    const picture = sharp(material.getBaseColorTexture()?.getImage() ?? undefined);
    expect((await picture.metadata()).hasAlpha).toBe(true);
  }
});

it('refuses one that blends, or has a part without a material', async () => {
  const io = await createIO();
  const idle = new Set(['Idle']);
  const blends = await changed((document) => {
    document.getRoot().listMaterials()[0]?.setAlphaMode('BLEND');
  });
  const bare = await changed((document) => {
    document.getRoot().listMeshes()[0]?.listPrimitives()[0]?.setMaterial(null);
  });

  await expect(deliveredCharacter(io, blends, idle)).rejects.toThrow('blends');
  await expect(deliveredCharacter(io, bare, idle)).rejects.toThrow('without a material');
});
