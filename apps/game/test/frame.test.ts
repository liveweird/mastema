import type { Atmosphere } from '@mastema/contracts';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { ATMOSPHERES, entry } from '../src/content';
import { FRAME_SWITCHES } from '../src/debug/picture';
import { BEAM_SHOWS, beamShare } from '../src/render/beam';
import { applyAtmosphere, atlasSplit, type DrawnFrame, withSoftBeams } from '../src/render/frame';

/** What the engine starts with, as far as an atmosphere sets it. */
function newFrame(): DrawnFrame {
  return {
    rendering: { toneMapping: pc.TONEMAP_LINEAR },
    bloom: { enabled: true, intensity: 0 },
    ssao: { enabled: true, type: pc.SSAOTYPE_NONE },
    volumetricFog: {
      enabled: false,
      density: 0.01,
      heightFalloff: 0.05,
      tint: new pc.Color(1, 1, 1),
      localIntensity: 1,
      localSteps: 12,
      scale: 0.5,
    },
    vignette: { enabled: true, intensity: 0 },
    grading: { enabled: false, saturation: 1, contrast: 1 },
  };
}

function drawn(atmosphere: Atmosphere, off: Parameters<typeof applyAtmosphere>[2] = []) {
  const frame = newFrame();
  applyAtmosphere(frame, atmosphere, off);
  return frame;
}

const named = (id: string): Atmosphere => entry(ATMOSPHERES, id);

describe('an atmosphere', () => {
  // The numbers of the first two milestones, which the two reference pictures are drawn with.
  it('is as before under plain', () => {
    expect(drawn(named('plain'))).toEqual({
      rendering: { toneMapping: pc.TONEMAP_ACES },
      bloom: { enabled: true, intensity: 0.01 },
      ssao: { enabled: true, type: pc.SSAOTYPE_LIGHTING },
      volumetricFog: {
        enabled: true,
        density: 0.04,
        heightFalloff: 0.25,
        tint: new pc.Color(1, 1, 1),
        localIntensity: 0.5,
        localSteps: 12,
        scale: 0.5,
      },
      vignette: { enabled: true, intensity: 0 },
      // Off, for even a grading that changes nothing goes through the shader.
      grading: { enabled: false, saturation: 1, contrast: 1 },
    });
    expect(named('plain')).toMatchObject({
      ambient: [0.004, 0.0045, 0.006],
      exposure: 1,
      shadows: { atlas: 2048 },
    });
  });

  it('lays nothing over the light under calibration', () => {
    const frame = drawn(named('calibration'));

    expect(named('calibration').exposure).toBe(0.5);
    expect(frame.rendering.toneMapping).toBe(pc.TONEMAP_LINEAR);
    expect(frame.volumetricFog.enabled).toBe(false);
    expect(frame.bloom.intensity).toBe(0);
    expect(frame.ssao.type).toBe(pc.SSAOTYPE_NONE);
    expect(frame.vignette.intensity).toBe(0);
    expect(frame.grading.enabled).toBe(false);
  });

  // The engine adds contrast to the light itself: `0.5 + (light - 0.5) * contrast`. Above 1 that
  // cuts what is dim off to black, though the light level is not 0, and below 1 it greys the dark.
  it.each(Object.values(ATMOSPHERES))('$id leaves the dark as it is', ({ contrast }) => {
    expect(contrast).toBe(1);
  });

  it('gives the catacomb its tint, its vignette and its colours', () => {
    // Read from content, for these numbers are tuned.
    const { fog, vignette, saturation, contrast } = named('catacomb');
    const frame = drawn(named('catacomb'));
    const { tint } = frame.volumetricFog;

    expect([tint.r, tint.g, tint.b]).toEqual(fog.tint);
    expect(frame.vignette).toEqual({ enabled: true, intensity: vignette });
    expect(frame.grading).toEqual({ enabled: true, saturation, contrast });
  });
});

describe('a switch of the picture', () => {
  const effects = (frame: DrawnFrame) => ({
    fog: frame.volumetricFog.enabled,
    bloom: frame.bloom.enabled,
    occlusion: frame.ssao.enabled,
    vignette: frame.vignette.enabled,
    grading: frame.grading.enabled,
  });

  it('is there for every effect', () => {
    expect(Object.keys(effects(newFrame())).sort()).toEqual([...FRAME_SWITCHES].sort());
  });

  it.each(FRAME_SWITCHES)('turns %s off and leaves the others on', (name) => {
    const all = effects(drawn(named('catacomb')));

    expect(Object.values(all)).toEqual(FRAME_SWITCHES.map(() => true));
    expect(effects(drawn(named('catacomb'), [name]))).toEqual({ ...all, [name]: false });
  });
});

describe('the texture of the shadows', () => {
  it.each([
    [0, 1],
    [1, 1],
    [2, 2],
    [4, 2],
    [5, 3],
    [8, 3],
    // More lights than may cast at once need no more room.
    [30, 3],
  ])('has room for %i lights with %i fields along each side', (casters, split) => {
    expect(atlasSplit(casters, 8)).toBe(split);
  });
});

describe('the beam of a shaft', () => {
  it('comes out of the dark below its light and is whole well above a head', () => {
    expect(beamShare(0)).toBe(0);
    expect(beamShare(BEAM_SHOWS.from)).toBe(0);
    expect(beamShare(BEAM_SHOWS.whole)).toBe(1);
    for (let along = 0; along < 5; along += 0.1) {
      expect(beamShare(along + 0.1)).toBeGreaterThanOrEqual(beamShare(along));
    }
    // A shaft hangs 6.5 m up.
    expect(6.5 - BEAM_SHOWS.whole).toBeGreaterThan(2);
  });

  it('is drawn so by the shader of the engine, and only for a light with a cone', () => {
    const cone =
      'atten = atten * getSpotEffect(uniform.uVolLightDir.xyz, uniform.uVolLightSpot.x, uniform.uVolLightSpot.y, lightDirNorm);';
    const chunk = `before\nif (spot) {\n${cone}\n}\nafter`;

    const soft = withSoftBeams(chunk);

    expect(soft).toMatch(/^before\nif \(spot\) \{/);
    expect(soft).toMatch(
      /atten = atten \* smoothstep\(0\.600, 3\.400, dot\(lightVec, .*\)\);\n\}\nafter$/,
    );
    // Once, however often the fog is set anew.
    expect(withSoftBeams(soft)).toBe(soft);
  });

  it.each([undefined, 'another shader'])('stops the game when the engine has %s', (chunk) => {
    expect(() => withSoftBeams(chunk)).toThrow('beam');
  });
});
