// Generated from schemas/material.schema.json by `make contracts`. Do not edit.

/**
 * What a surface is made of. A model names its materials by their ids.
 */
export type Material = TexturedMaterial | PlainMaterial | AtlasMaterial;

/**
 * Stone from three textures, which repeat.
 */
export interface TexturedMaterial {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * Which kind of material this is.
   */
  kind: 'textured';
  /**
   * The folder under assets/ that holds colour.webp, normal.webp and arm.webp, which gives the occlusion, the roughness and the metal of each point.
   */
  textures: string;
  /**
   * How far one copy of the textures spans, in metres.
   */
  metres: number;
  /**
   * What the colours are multiplied by: red, green and blue, each from 0 to 1.
   *
   * @minItems 3
   * @maxItems 3
   */
  tint: [number, number, number];
  /**
   * How deep the relief looks. No unit: 1 is as the texture says.
   */
  normal: number;
  /**
   * What the metal of the texture is multiplied by, from 0 to 1.
   */
  metalness: number;
}
/**
 * One colour all over, for small things.
 */
export interface PlainMaterial {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * Which kind of material this is.
   */
  kind: 'plain';
  /**
   * Red, green and blue, each from 0 to 1.
   *
   * @minItems 3
   * @maxItems 3
   */
  colour: [number, number, number];
  /**
   * How smooth it is, from 0 (rough) to 1 (a mirror).
   */
  gloss: number;
  /**
   * How far it is a metal, from 0 (not at all) to 1.
   */
  metalness: number;
}
/**
 * Colours picked from one small picture that many models share.
 */
export interface AtlasMaterial {
  /**
   * The name that other content and code use for this. The file has the same name.
   */
  id: string;
  /**
   * Which kind of material this is.
   */
  kind: 'atlas';
  /**
   * The path of that picture under assets/.
   */
  atlas: string;
  /**
   * How smooth it is, from 0 (rough) to 1 (a mirror).
   */
  gloss: number;
  /**
   * How far it is a metal, from 0 (not at all) to 1.
   */
  metalness: number;
}
