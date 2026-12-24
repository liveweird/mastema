import type { Material } from '@mastema/contracts';
import * as pc from 'playcanvas';

import type { Assets } from '../assets';

/** A surface of one colour, for small things. `metalness` is 0 for wood and near 1 for iron. */
export function plainMaterial(
  colour: pc.Color,
  metalness: number,
  gloss: number,
): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.diffuse = colour;
  material.useMetalness = true;
  material.metalness = metalness;
  material.gloss = gloss;
  material.update();
  return material;
}

export function glowMaterial(colour: pc.Color, intensity: number): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.diffuse = new pc.Color(0, 0, 0);
  material.emissive = colour;
  material.emissiveIntensity = intensity;
  material.update();
  return material;
}

/** A material of content/, in the two ways that a piece needs it. */
export interface Surface {
  readonly whole: pc.StandardMaterial;
  /** For a mesh drawn in part. Dithered, so nothing has to be sorted. */
  readonly dithered: pc.StandardMaterial;
}

async function readMaterial(assets: Assets, from: Material): Promise<pc.StandardMaterial> {
  const material = new pc.StandardMaterial();
  material.name = from.id;
  material.useMetalness = true;
  material.metalness = from.metalness;
  switch (from.kind) {
    case 'plain':
      material.diffuse = new pc.Color(...from.colour);
      material.gloss = from.gloss;
      break;
    case 'atlas':
      material.diffuseMap = await assets.texture(from.atlas, true);
      material.gloss = from.gloss;
      break;
    case 'textured': {
      const [colour, normal, arm] = await Promise.all([
        assets.texture(`${from.textures}/colour.webp`, true),
        assets.texture(`${from.textures}/normal.webp`, false),
        assets.texture(`${from.textures}/arm.webp`, false),
      ]);
      material.diffuseMap = colour;
      material.diffuse = new pc.Color(...from.tint);
      material.normalMap = normal;
      material.bumpiness = from.normal;
      material.aoMap = arm;
      material.aoMapChannel = 'r';
      // Ambient light is almost nothing, so the joints would not show if torchlight reached them.
      material.occludeDirect = true;
      // The texture says how rough the stone is, not how smooth.
      material.glossMap = arm;
      material.glossMapChannel = 'g';
      material.glossInvert = true;
      material.gloss = 1;
      material.metalnessMap = arm;
      material.metalnessMapChannel = 'b';
      const tiling = new pc.Vec2(1 / from.metres, 1 / from.metres);
      // The engine counts v from the other end of the texture.
      const offset = new pc.Vec2(0, 1 - 1 / from.metres);
      for (const map of ['diffuse', 'normal', 'ao', 'gloss', 'metalness'] as const) {
        material[`${map}MapTiling`] = tiling;
        material[`${map}MapOffset`] = offset;
      }
      break;
    }
  }
  material.update();
  return material;
}

/** Makes the material that a model names, with its textures. */
export async function loadSurface(assets: Assets, from: Material): Promise<Surface> {
  const whole = await readMaterial(assets, from);
  const dithered = whole.clone();
  dithered.opacityDither = pc.DITHER_BAYER8;
  dithered.update();
  return { whole, dithered };
}
