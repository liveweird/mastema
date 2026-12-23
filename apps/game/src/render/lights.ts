// The drawn lights follow the simulated ones: nothing about a light is decided here.
import type { SimLight } from '@mastema/sim';
import * as pc from 'playcanvas';

/**
 * The calibration of the picture: the engine intensity of a light of brightness 1. Change this,
 * not the content, when the whole picture is too bright or too dark.
 */
export const INTENSITY_PER_BRIGHTNESS = 3.5;

/**
 * The intensity that gives light in proportion to `brightness`. PlayCanvas raises an intensity
 * below 1 to the power 2.2 (`scene/light.js`), which would make a dim light far too dim.
 */
export function engineIntensity(brightness: number): number {
  const wanted = brightness * INTENSITY_PER_BRIGHTNESS;
  return wanted >= 1 ? wanted : wanted ** (1 / 2.2);
}

/**
 * How light fades with distance in the picture: the curve of `lightLevelAt`, in the engine's shader
 * language. The engine's own curves fade far sooner, so a place that counts as half lit would look
 * dark. Both of the engine's modes get this curve. Area lights, which the game does not
 * use, would still keep the engine's own.
 */
const FADE =
  'return square(saturate(1.0 - dot(lightDir, lightDir) / (lightRadius * lightRadius)));';

/** Makes the lights on this device fade as in the simulation. Call it before anything is drawn. */
export function fadeAsSimulated(device: pc.GraphicsDevice): void {
  const chunks = pc.ShaderChunks.get(device, pc.SHADERLANGUAGE_WGSL);
  for (const [name, from] of [
    ['falloffLinearPS', 'getFalloffLinear'],
    ['falloffInvSquaredPS', 'getFalloffInvSquared'],
  ] as const) {
    // The engine's types do not say that a chunk is text.
    const chunk: unknown = chunks.get(name);
    const start = typeof chunk === 'string' ? chunk.indexOf(`fn ${from}(`) : -1;
    if (typeof chunk !== 'string' || start < 0) {
      throw new Error(`The engine has no ${from} to replace`);
    }
    // Whatever comes before it in the chunk stays: the engine uses it elsewhere.
    chunks.set(
      name,
      `${chunk.slice(0, start)}fn ${from}(lightRadius: f32, lightDir: vec3f) -> f32 {\n\t${FADE}\n}\n`,
    );
  }
}

/** The height of a flame of brightness 1, in metres. */
export const FLAME_HEIGHT = 0.42;

/** The drawn height of a flame. It leaps and sinks with the light, within what looks like fire. */
export function flameHeight(brightness: number): number {
  return FLAME_HEIGHT * Math.min(1.6, Math.max(0.3, brightness));
}

/** What of an engine light the simulation decides. */
export type DrawnLight = Pick<pc.LightComponent, 'color' | 'intensity' | 'range' | 'castShadows'>;

/**
 * Copies a simulated light to its engine light. It runs every frame, so it allocates nothing:
 * `colour` is room to hand the colour over, which the engine then copies.
 */
export function copyLight(from: SimLight, to: DrawnLight, colour: pc.Color): void {
  // By index: unpacking the array would make an iterator.
  colour.r = from.source.colour[0];
  colour.g = from.source.colour[1];
  colour.b = from.source.colour[2];
  to.color = colour;
  to.intensity = engineIntensity(from.brightness);
  to.range = from.source.reach;
  to.castShadows = from.source.castsShadows;
}
