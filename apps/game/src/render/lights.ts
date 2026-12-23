// The drawn lights follow the simulated ones: nothing about a light is decided here.
import type { SimLight } from '@mastema/sim';
import type * as pc from 'playcanvas';

/**
 * The calibration of the picture: the engine intensity of a light of brightness 1. Change this,
 * not the content, when the whole picture is too bright or too dark.
 */
export const INTENSITY_PER_BRIGHTNESS = 2;

/**
 * The intensity that gives light in proportion to `brightness`. PlayCanvas raises an intensity
 * below 1 to the power 2.2 (`scene/light.js`), which would make a dim light far too dim.
 */
export function engineIntensity(brightness: number): number {
  const wanted = brightness * INTENSITY_PER_BRIGHTNESS;
  return wanted >= 1 ? wanted : wanted ** (1 / 2.2);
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
