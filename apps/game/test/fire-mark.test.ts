import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { COAL_MARK, markAsCoal, withCoalMark } from '../src/render/fire-mark';
import { headlessApp } from './headless';

const OPAQUE = 'output.color = vec4f(output.color.rgb, 1.0);';

describe('the mark of a coal', () => {
  it('takes the place of the alpha of what hides everything behind it, and of nothing else', () => {
    const marked = withCoalMark(`#if BLEND\nblended\n#else\n${OPAQUE}\n#endif`);

    expect(marked).toBe(
      `#if BLEND\nblended\n#else\noutput.color = vec4f(output.color.rgb, ${COAL_MARK.toFixed(1)});\n#endif`,
    );
  });

  it.each([undefined, 'another shader'])('stops the game when the engine has %s', (chunk) => {
    expect(() => withCoalMark(chunk)).toThrow('alpha');
  });

  // Asked of the engine itself, so an upgrade that changes its shader fails here.
  it('is put into the shader that the engine has', () => {
    const { graphicsDevice } = headlessApp();
    const material = new pc.StandardMaterial();

    markAsCoal(graphicsDevice, material);

    expect(material.getShaderChunks(pc.SHADERLANGUAGE_WGSL).get('outputAlphaPS')).toContain(
      COAL_MARK.toFixed(1),
    );
  });
});
