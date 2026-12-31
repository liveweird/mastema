// The patch of a thing that warms: it chars and glows from one side (`src/render/char-patch.ts`).
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { markToChar, withChar } from '../src/render/char-patch';
import { headlessApp } from './headless';

describe('the patch that chars', () => {
  it('runs after the chunk of the engine, which it renames and keeps', () => {
    const patched = withChar('fn getAlbedo() {\n\tdAlbedo = a;\n}\n', 'getAlbedo', 'after();');

    expect(patched).toContain('fn getWholeAlbedo() {\n\tdAlbedo = a;\n}');
    expect(patched).toMatch(/fn getAlbedo\(\) \{\n\tgetWholeAlbedo\(\);\n\tafter\(\);\n\}/);
  });

  it.each([undefined, 'another shader'])('stops the game when the engine has %s', (chunk) => {
    expect(() => withChar(chunk, 'getEmission', '')).toThrow('getEmission');
  });

  // Asked of the engine itself, so an upgrade that changes its shader fails here.
  it('goes into the colour and the glow of the shader that the engine has', () => {
    const { graphicsDevice } = headlessApp();
    const material = new pc.StandardMaterial();

    markToChar(graphicsDevice, material);

    const chunks = material.getShaderChunks(pc.SHADERLANGUAGE_WGSL);
    expect(chunks.get('diffusePS')).toContain('charAt');
    expect(chunks.get('emissivePS')).toContain('charGlow');
  });
});
