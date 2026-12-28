// What the characters are made of: the textures of a look, and the material that wears them.
import type { Field } from '@mastema/contracts';
import * as pc from 'playcanvas';

import { GRIME_SIZE, paintGrime } from './grime';
import { PALETTE_SIZE, paintGlow, paintPalette, paintSurfaces } from './palette';

/** How often the dirt repeats in one unit of the file. */
const DIRT_PER_UNIT = 0.9;
/** How deep the dents and folds look, from 0 to 1. */
const BUMPS = 0.6;

/** The dirt, which every look shares. */
export interface Dirt {
  readonly colour: pc.Texture;
  readonly normal: pc.Texture;
}

const texture = (
  device: pc.GraphicsDevice,
  name: string,
  size: { readonly width: number; readonly height: number },
  format: number,
  pixels: Uint8Array,
  repeats: boolean,
): pc.Texture =>
  new pc.Texture(device, {
    ...size,
    name,
    format,
    mipmaps: repeats,
    addressU: repeats ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE,
    addressV: repeats ? pc.ADDRESS_REPEAT : pc.ADDRESS_CLAMP_TO_EDGE,
    levels: [pixels],
  });

export function createDirt(device: pc.GraphicsDevice): Dirt {
  const { colour, normal } = paintGrime();
  const size = { width: GRIME_SIZE, height: GRIME_SIZE };
  return {
    colour: texture(device, 'grime', size, pc.PIXELFORMAT_SRGBA8, colour, true),
    normal: texture(device, 'dents', size, pc.PIXELFORMAT_RGBA8, normal, true),
  };
}

/** The colours and the surfaces of one look. */
export interface Paints {
  readonly colour: pc.Texture;
  readonly surface: pc.Texture;
  readonly glow: pc.Texture;
}

export function createPaints(
  device: pc.GraphicsDevice,
  id: string,
  palette: readonly Field[],
): Paints {
  const make = (name: string, format: number, pixels: Uint8Array) =>
    texture(device, `${name} of ${id}`, PALETTE_SIZE, format, pixels, false);
  return {
    colour: make('palette', pc.PIXELFORMAT_SRGBA8, paintPalette(palette)),
    surface: make('surfaces', pc.PIXELFORMAT_RGBA8, paintSurfaces(palette)),
    glow: make('glow', pc.PIXELFORMAT_SRGBA8, paintGlow(palette)),
  };
}

/** A material in the colours of a look, with dirt on it. `bright` is a share of those colours. */
export function wornMaterial(paints: Paints, dirt: Dirt, bright: number): pc.StandardMaterial {
  const material = new pc.StandardMaterial();
  material.diffuse = new pc.Color(bright, bright, bright);
  material.diffuseMap = paints.colour;
  material.useMetalness = true;
  material.metalness = 1;
  material.metalnessMap = paints.surface;
  material.metalnessMapChannel = 'b';
  material.gloss = 1;
  material.glossMap = paints.surface;
  material.glossMapChannel = 'g';
  const tiling = new pc.Vec2(DIRT_PER_UNIT, DIRT_PER_UNIT);
  material.diffuseDetailMap = dirt.colour;
  material.diffuseDetailMapUv = 1;
  material.diffuseDetailMapTiling = tiling;
  material.diffuseDetailMode = pc.DETAILMODE_MUL;
  material.normalMap = dirt.normal;
  material.normalMapUv = 1;
  material.normalMapTiling = tiling;
  material.bumpiness = BUMPS;
  // A figure that fades takes its shadow with it.
  material.opacityShadowDither = pc.DITHER_BAYER8;
  material.emissiveMap = paints.glow;
  return material;
}

/**
 * A material with the textures that a file brings, for one figure. It has its dirt in them, so none
 * is laid on it, and `tools/assets/delivered.mjs` has put in the picture of its glow.
 */
export function ownMaterial(from: pc.StandardMaterial, bright: number): pc.StandardMaterial {
  if (!from.emissiveMap) throw new Error(`The material '${from.name}' has no picture of its glow`);
  const material = from.clone();
  material.diffuse = from.diffuse.clone().mulScalar(bright);
  material.opacityShadowDither = pc.DITHER_BAYER8;
  return material;
}
