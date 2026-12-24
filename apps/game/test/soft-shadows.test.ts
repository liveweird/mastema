import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { ATMOSPHERES, entry } from '../src/content';
import { setUpLighting } from '../src/render/frame';
import { SOFT_SHADOWS, withSoftShadows } from '../src/render/soft-shadows';
import { headlessApp } from './headless';

/** The part of the engine's shader that is changed, as it is in PlayCanvas 2.25. */
const LINE = 'return getShadowPCF5x5(shadowMap, shadowMapSampler, shadowCoord, shadowParams);';
const ENGINE = `before
#if defined(CLUSTER_SHADOW_TYPE_PCF5)
fn getShadowOmniClusteredPCF5(shadowMap: texture_depth_2d) -> f32 {
	let shadowCoord: vec3f = vec3f(uv, shadowZ);
	${LINE}
}
fn getShadowSpotClusteredPCF5(shadowMap: texture_depth_2d) -> f32 {
	${LINE}
}
#endif
after`;

describe('the shader of soft shadows', () => {
  it('takes the place of the widest filter of a light that shines every way, and of no other', () => {
    const soft = withSoftShadows(ENGINE);

    expect(soft.match(/return getSoftShadow\(/g)).toHaveLength(1);
    expect(soft.indexOf('return getSoftShadow(')).toBeLessThan(
      soft.indexOf('fn getShadowSpotClusteredPCF5'),
    );
    expect(soft.split(LINE)).toHaveLength(2);
    expect(soft).toMatch(/^before\n/);
    expect(soft).toMatch(/\nafter$/);
  });

  it('is put in once, however often it is asked for', () => {
    const soft = withSoftShadows(ENGINE);

    expect(withSoftShadows(soft)).toBe(soft);
  });

  it.each([
    ['no shader', undefined],
    ['another shader', 'something else'],
    ['no guard', ENGINE.replace('CLUSTER_SHADOW_TYPE_PCF5', 'ANOTHER')],
    // The line of the next function must not be taken for it.
    ['another filter', ENGINE.replace(LINE, 'return 1.0;')],
  ])('stops the game when the engine has %s', (_, chunk) => {
    expect(() => withSoftShadows(chunk)).toThrow('shadows');
  });
});

it('knows the shader that the engine has', () => {
  const { graphicsDevice } = headlessApp();
  const chunks = pc.ShaderChunks.get(graphicsDevice, pc.SHADERLANGUAGE_WGSL);

  expect(withSoftShadows(chunks.get('clusteredLightShadowsPS'))).toContain('getSoftShadow');
});

describe('the shadows of an atmosphere', () => {
  /** The filter that a room is set up with, over the shader above. */
  const filterOf = (id: string, off: Parameters<typeof setUpLighting>[2]['off'] = []): number => {
    const app = headlessApp();
    pc.ShaderChunks.get(app.graphicsDevice, pc.SHADERLANGUAGE_WGSL).set(
      'clusteredLightShadowsPS',
      ENGINE,
    );
    setUpLighting(app, entry(ATMOSPHERES, id), { atlas: null, casters: 8, off });
    return app.scene.lighting.shadowType;
  };

  it('are soft in the catacomb, unless that is switched off', () => {
    expect(filterOf('catacomb')).toBe(SOFT_SHADOWS);
    expect(filterOf('catacomb', ['soft'])).toBe(pc.SHADOW_PCF3_32F);
  });

  // The reference pictures and the measuring of the light were made with the engine's own filter.
  it.each(['plain', 'calibration'])('are those of the engine under %s', (id) => {
    expect(filterOf(id)).toBe(pc.SHADOW_PCF3_32F);
  });
});
