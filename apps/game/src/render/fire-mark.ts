// What burns marks itself in the alpha of the picture, so that the grading of a pale atmosphere can
// leave it its colour (render/frame.ts). Nothing else is drawn with an alpha above 1. The cards of
// flames and embers add up to 1 each (`shownAsFire` in cards.ts), and a coal writes `COAL_MARK`.
import * as pc from 'playcanvas';

/** The alpha of a coal: far above what the cards before it add up to. */
export const COAL_MARK = 100;

/** The line of the engine that writes the alpha of what hides everything behind it. */
const OPAQUE = 'output.color = vec4f(output.color.rgb, 1.0);';

/**
 * The engine's shader for the alpha of a surface, with the mark of a coal in place of 1. It throws
 * when the engine has another shader than the one known here.
 */
export function withCoalMark(chunk: unknown): string {
  if (typeof chunk !== 'string' || !chunk.includes(OPAQUE)) {
    throw new Error('The engine writes the alpha of a surface in another way than before');
  }
  return chunk.replace(OPAQUE, OPAQUE.replace('1.0', COAL_MARK.toFixed(1)));
}

/** Marks a material as a coal. */
export function markAsCoal(device: pc.GraphicsDevice, material: pc.Material): void {
  const engine: unknown = pc.ShaderChunks.get(device, pc.SHADERLANGUAGE_WGSL).get('outputAlphaPS');
  material.shaderChunksVersion = '2.25';
  material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set('outputAlphaPS', withCoalMark(engine));
}
