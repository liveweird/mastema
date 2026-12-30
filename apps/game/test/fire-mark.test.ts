import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import {
  COAL_MARK,
  FIGURE_MARK,
  markAsCoal,
  markAsFigure,
  withMark,
} from '../src/render/fire-mark';
import { headlessApp } from './headless';

const OPAQUE = 'output.color = vec4f(output.color.rgb, 1.0);';

describe('the marks of what keeps its colour', () => {
  it('takes the place of the alpha of what hides everything behind it, and of nothing else', () => {
    const marked = withMark(`#if BLEND\nblended\n#else\n${OPAQUE}\n#endif`, 0.75);

    expect(marked).toBe(
      `#if BLEND\nblended\n#else\noutput.color = vec4f(output.color.rgb, 0.75);\n#endif`,
    );
  });

  it.each([undefined, 'another shader'])('stops the game when the engine has %s', (chunk) => {
    expect(() => withMark(chunk, COAL_MARK)).toThrow('alpha');
  });

  // Asked of the engine itself, so an upgrade that changes its shader fails here.
  it.each([
    ['a coal', markAsCoal, COAL_MARK],
    ['a figure', markAsFigure, FIGURE_MARK],
  ])('puts that of %s into the shader that the engine has', (_what, markAs, mark) => {
    const { graphicsDevice } = headlessApp();
    const material = new pc.StandardMaterial();

    markAs(graphicsDevice, material);

    expect(material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).get('outputAlphaPS')).toContain(
      `vec4f(output.color.rgb, ${mark.toFixed(2)})`,
    );
  });

  // A flame adds up to 1 to what is behind it, and what goes beyond 1 is taken for fire.
  it('is no fire for a figure, and lets the heart of a flame before one be fire', () => {
    expect(FIGURE_MARK).toBeLessThan(1);
    expect(FIGURE_MARK).toBeGreaterThan(0.5);
  });
});
