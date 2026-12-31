import type { LightSource } from '@mastema/contracts';
import { createSim, type SimLight } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import * as pc from 'playcanvas';
import { describe, expect, it } from 'vitest';

import { entry, LIGHT_SOURCES } from '../src/content';
import {
  checkSpotCurve,
  copyLight,
  type DrawnLight,
  engineIntensity,
  engineType,
  flameStretch,
  shareOfPlain,
  INTENSITY_PER_BRIGHTNESS,
} from '../src/render/lights';

const SOURCE: LightSource = {
  id: 'test-flame',
  colour: [0.1, 0.2, 0.3],
  brightness: 1,
  reach: 7,
  flicker: { amount: 0, perSecond: 0 },
  castsShadows: false,
  shape: { kind: 'point' },
  drawnAs: 'flame',
  putOut: null,
  kindle: null,
  burns: null,
};
const TORCH = entry(LIGHT_SOURCES, 'torch').colour;

const ORIGIN = { x: 0, y: 0, z: 0 };

/** A light as the simulation makes it, with the brightness wanted. */
function simLight(
  brightness: number,
  source = SOURCE,
  towards: SimLight['position'] | null = null,
): SimLight {
  const world = new FakeWorld([]);
  const { lights } = createSim({ seed: 1, world, lights: [{ source, position: ORIGIN, towards }] });
  const [light] = lights;
  if (!light) throw new Error('The simulation has no light');
  return { ...light, lit: brightness > 0, brightness };
}

const beam = (inner: number, outer: number): LightSource => ({
  ...SOURCE,
  shape: { kind: 'cone', inner, outer },
  drawnAs: 'shaft',
});

/** An engine light in name only, on a real node. Like the engine's, it keeps its own colour. */
function drawn(): DrawnLight {
  const colour = new pc.Color();
  return {
    place: new pc.GraphNode(),
    light: {
      get color() {
        return colour;
      },
      set color(value: pc.Color) {
        colour.copy(value);
      },
      intensity: 0,
      range: 0,
      castShadows: true,
      shadowIntensity: 1,
      innerConeAngle: 0,
      outerConeAngle: 0,
      volumetricScattering: 0,
    },
  };
}

/** How PlayCanvas turns an intensity into the light it gives (`scene/light.js`). */
const lightGiven = (intensity: number): number => (intensity >= 1 ? intensity : intensity ** 2.2);

/** How bright a colour looks, made linear by PlayCanvas itself, as it does for a light. */
const luminance = (colour: LightSource['colour']): number => {
  const { r, g, b } = new pc.Color().linear(new pc.Color(...colour));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

describe('copyLight', () => {
  it('takes colour, reach, shadows and brightness from the simulation', () => {
    const to = drawn();

    copyLight(simLight(0.9), ORIGIN, to);

    const { color, range, castShadows, intensity } = to.light;
    expect([color.r, color.g, color.b]).toEqual([0.1, 0.2, 0.3]);
    expect(range).toBe(7);
    expect(castShadows).toBe(false);
    expect(intensity).toBe(engineIntensity(0.9, SOURCE.colour));
  });

  it.each([
    [1, true],
    [0.4, true],
    [0, false],
  ])('draws %s of its shadow, and nothing at 0', (shadow, casts) => {
    const to = drawn();

    copyLight(simLight(1, { ...SOURCE, castsShadows: true }), ORIGIN, to, shadow);

    expect(to.light.shadowIntensity).toBe(shadow);
    expect(to.light.castShadows).toBe(casts);
    // The light itself is as before.
    expect(to.light.intensity).toBe(engineIntensity(1, SOURCE.colour));
  });

  it('follows each change of brightness', () => {
    const to = drawn();

    copyLight(simLight(1.2), ORIGIN, to);
    copyLight(simLight(0), ORIGIN, to);

    expect(to.light.intensity).toBe(0);
  });

  it('puts the light where it is to be drawn, which may be between two ticks', () => {
    const to = drawn();

    copyLight(simLight(1), { x: 1, y: 2, z: 3 }, to);
    copyLight(simLight(1), { x: 1.5, y: 2, z: 3 }, to);

    const { x, y, z } = to.place.getLocalPosition();
    expect([x, y, z]).toEqual([1.5, 2, 3]);
  });

  it.each([
    [{ x: 0, y: -1, z: 0 }],
    [{ x: 0, y: 5, z: 0 }],
    [{ x: 3, y: 0, z: 0 }],
    [{ x: 0.2, y: -6.5, z: 0.2 }],
    [{ x: -2, y: 1, z: -4 }],
  ])('points a cone towards %j', (towards) => {
    const to = drawn();
    const from = simLight(1, beam(7, 11), towards);

    copyLight(from, ORIGIN, to);

    // A spot light of the engine shines down its own y axis.
    const { up } = to.place;
    const axis = from.cone?.axis ?? ORIGIN;
    expect(-up.x).toBeCloseTo(axis.x, 6);
    expect(-up.y).toBeCloseTo(axis.y, 6);
    expect(-up.z).toBeCloseTo(axis.z, 6);
  });

  it('leaves a light without a cone unturned', () => {
    const to = drawn();

    copyLight(simLight(1), ORIGIN, to);

    expect(to.place.getLocalRotation().equals(pc.Quat.IDENTITY)).toBe(true);
  });

  it('lights the fog with flames and shafts, not with fungus or runes', () => {
    const scatter = (drawnAs: LightSource['drawnAs']): number => {
      const to = drawn();
      copyLight(simLight(1, { ...SOURCE, drawnAs }), ORIGIN, to);
      return to.light.volumetricScattering;
    };

    expect(scatter('flame')).toBe(1);
    expect(scatter('shaft')).toBeGreaterThan(0);
    expect(scatter('fungus')).toBe(0);
    expect(scatter('rune')).toBe(0);
  });

  it.each([
    ['a torch that somebody carries', { carriedBy: 0 }],
    ['the fire on somebody', { burnsOn: 0 }],
  ])('lights less of the fog with %s, which would hide him', (_, goes) => {
    const to = drawn();
    copyLight({ ...simLight(1), ...goes }, ORIGIN, to);

    expect(to.light.volumetricScattering).toBeGreaterThan(0);
    expect(to.light.volumetricScattering).toBeLessThan(0.5);
  });

  it.each([1, 0.4, 0])('lights the fog by the share %s that is drawn of its look', (drawnShare) => {
    const to = drawn();
    copyLight(simLight(1), ORIGIN, to);
    const whole = to.light.volumetricScattering;

    copyLight(simLight(1), ORIGIN, to, 1, drawnShare);

    expect(to.light.volumetricScattering).toBeCloseTo(whole * drawnShare, 9);
    // The light itself is as before.
    expect(to.light.intensity).toBe(engineIntensity(1, SOURCE.colour));
    expect(to.light.range).toBe(SOURCE.reach);
  });
});

describe('the kind of engine light', () => {
  it('is a spot light for a cone and shines on every side otherwise', () => {
    expect(engineType(simLight(1))).toBe('omni');
    expect(engineType(simLight(1, beam(7, 11), { x: 0, y: -1, z: 0 }))).toBe('spot');
  });
});

/** The number that 16 bits stand for. */
function fromHalf(bits: number): number {
  const exponent = (bits >> 10) & 31;
  const fraction = bits & 1023;
  return exponent === 0 ? fraction * 2 ** -24 : (1 + fraction / 1024) * 2 ** (exponent - 15);
}

describe('the angles of a cone', () => {
  // With clustered lighting the engine shrinks both. This asks the engine itself, so an engine
  // that no longer does so fails here.
  it.each([
    [7, 11],
    [0, 1],
    [30, 45],
    [50, 70],
    [80, 89],
  ])('reach the shader as the simulation has them, for %s and %s degrees', (inner, outer) => {
    const to = drawn();
    const from = simLight(1, beam(inner, outer), { x: 0, y: -1, z: 0 });
    copyLight(from, ORIGIN, to);

    const light = new pc.Light(new pc.NullGraphicsDevice(), true);
    light.innerConeAngle = to.light.innerConeAngle;
    light.outerConeAngle = to.light.outerConeAngle;

    // The engine packs a cosine near 1 as its distance from 1, and says so in a flag.
    const [, , , flags = 0, first = 0, second = 0] = light.clusteredData16;
    const cosInner = flags & 1 ? 1 - fromHalf(first) : fromHalf(first);
    const cosOuter = flags & 2 ? 1 - fromHalf(second) : fromHalf(second);
    // Within what 16 bits can say: the engine's shrinking is 20 times as much.
    const degrees = (cosine: number): number => (Math.acos(cosine) * 180) / Math.PI;
    expect(Math.abs(degrees(cosInner) - inner)).toBeLessThanOrEqual(inner * 0.0005);
    expect(Math.abs(degrees(cosOuter) - outer)).toBeLessThanOrEqual(outer * 0.0005);
  });
});

describe('the curve of a spot light', () => {
  const chunk = (body: string): string =>
    `\nfn getSpotEffect(lightSpotDir: vec3f, lightInnerConeAngle: f32, lightOuterConeAngle: f32, lightDirNorm: vec3f) -> f32 {\n${body}\n}`;
  const KNOWN = chunk(
    '\tlet cosAngle: f32 = dot(lightDirNorm, lightSpotDir);\n\treturn smoothstep(lightOuterConeAngle, lightInnerConeAngle, cosAngle);',
  );

  it('is taken when it is the one of the simulation, however it is spaced', () => {
    expect(() => {
      checkSpotCurve(KNOWN);
      checkSpotCurve(KNOWN.replaceAll(/\s+/g, '  '));
    }).not.toThrow();
  });

  it.each([
    ['another curve', KNOWN.replace('smoothstep', 'linearstep')],
    ['one more factor', KNOWN.replace('cosAngle);\n}', 'cosAngle) * 0.5;\n}')],
    ['no chunk', undefined],
  ])('stops the game when there is %s', (_, changed) => {
    expect(() => {
      checkSpotCurve(changed);
    }).toThrow('spot');
  });
});

describe('engineIntensity', () => {
  it.each([0, 0.1, 0.4, 0.5, 0.77, 1, 1.23, 3])(
    'gives light in proportion to a brightness of %s',
    (brightness) => {
      expect(lightGiven(engineIntensity(brightness, TORCH))).toBeCloseTo(
        brightness * INTENSITY_PER_BRIGHTNESS,
        10,
      );
    },
  );

  // The light level knows no colour, so a violet light of level 0.3 has to look as bright as fire.
  it.each(Object.values(LIGHT_SOURCES))(
    'makes $id look as bright as a torch of its brightness',
    ({ colour }) => {
      const looks = (of: LightSource['colour']): number =>
        lightGiven(engineIntensity(0.6, of)) * luminance(of);

      expect(looks(colour) / looks(TORCH)).toBeCloseTo(1, 10);
    },
  );
});

describe('the stretch of a flame', () => {
  const flame = (brightness: number): SimLight =>
    simLight(brightness, { ...SOURCE, brightness: 1.2 });

  it('follows the brightness, and is 1 at the plain brightness of its source', () => {
    expect(flameStretch(flame(1.2))).toBe(1);
    expect(flameStretch(flame(1.4))).toBeGreaterThan(flameStretch(flame(1)));
  });

  it('is at its lowest for a source of no brightness, which glows not at all', () => {
    const none = simLight(0, { ...SOURCE, brightness: 0 });

    expect(shareOfPlain(none)).toBe(0);
    expect(flameStretch(none)).toBe(0.3);
  });

  it('stays within what looks like fire', () => {
    expect(flameStretch(flame(0.01))).toBe(0.3);
    expect(flameStretch(flame(50))).toBe(1.6);
  });
});
