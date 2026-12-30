// What keeps its colour marks itself in the alpha of the picture, so that the grading of a pale
// atmosphere can leave it that (render/frame.ts). Only what burns is drawn with an alpha above 1: the
// cards of flames and embers add up to 1 each (`shownAsFire` in cards.ts), and a coal writes
// `COAL_MARK`. Only a figure and a thing that can burn write one below 1, `FIGURE_MARK`.
import * as pc from 'playcanvas';

/** The alpha of a coal: far above what the cards before it add up to. */
export const COAL_MARK = 100;
/**
 * The alpha of a figure. Little under 1, so that the heart of a flame before a figure still adds up to
 * a flame. Its faint fringe there adds up to 1, and is as pale as the stone.
 */
export const FIGURE_MARK = 0.75;

/** The line of the engine that writes the alpha of what hides everything behind it. */
const OPAQUE = 'output.color = vec4f(output.color.rgb, 1.0);';

/**
 * The engine's shader for the alpha of a surface, with a mark in place of 1. It throws when the engine
 * has another shader than the one known here.
 */
export function withMark(chunk: unknown, mark: number): string {
  if (typeof chunk !== 'string' || !chunk.includes(OPAQUE)) {
    throw new Error('The engine writes the alpha of a surface in another way than before');
  }
  return chunk.replace(OPAQUE, OPAQUE.replace('1.0', mark.toFixed(2)));
}

function markAs(device: pc.GraphicsDevice, material: pc.Material, mark: number): void {
  const engine: unknown = pc.ShaderChunks.get(device, pc.SHADERLANGUAGE_WGSL).get('outputAlphaPS');
  material.shaderChunksVersion = '2.25';
  material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).set('outputAlphaPS', withMark(engine, mark));
}

/** Marks a material as a coal. */
export const markAsCoal = (device: pc.GraphicsDevice, material: pc.Material): void => {
  markAs(device, material, COAL_MARK);
};

/** Marks a material as that of a figure, or of a thing that keeps its colour as one does. */
export const markAsFigure = (device: pc.GraphicsDevice, material: pc.Material): void => {
  markAs(device, material, FIGURE_MARK);
};
