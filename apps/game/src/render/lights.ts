// The drawn lights follow the simulated ones: nothing about a light is decided here.
import type { LightSource } from '@mastema/contracts';
import type { Point, SimLight } from '@mastema/sim';
import * as pc from 'playcanvas';

type Colour = LightSource['colour'];

/**
 * The calibration of the picture: the engine intensity of a light of brightness 1 with the colour
 * of a torch. Change this, not the content, when the whole picture is too bright or too dark.
 */
export const INTENSITY_PER_BRIGHTNESS = 3.5;

/** The calibration of the fog: how much of its light each kind scatters into it. */
const SCATTER: Readonly<Record<LightSource['drawnAs'], number>> = {
  flame: 1,
  // Seen from the side and from above, a beam scatters little towards the camera.
  shaft: 60,
  // A glow on a cap or a stone, not a cloud of light.
  fungus: 0,
  rune: 0,
};

/**
 * What a carried torch scatters of that, or the fire on somebody. Its cloud hangs right before him,
 * and would wash him out.
 */
const SCATTER_CARRIED = 0.2;

/** Undoes the curve of an sRGB screen, as PlayCanvas does for a light's colour (`core/math/color.js`). */
function linear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** How bright a colour looks. */
function luminance(colour: Colour): number {
  // By index: unpacking the array would make an iterator, and this runs every frame.
  return 0.2126 * linear(colour[0]) + 0.7152 * linear(colour[1]) + 0.0722 * linear(colour[2]);
}

/** That of a torch, which the picture was calibrated with. */
const TORCH_LUMINANCE = luminance([1, 0.55, 0.22]);

/**
 * The intensity that gives light in proportion to `brightness`, and as bright to the eye whatever
 * its colour: the light level knows no colour. PlayCanvas raises an intensity below 1 to the power
 * 2.2 (`scene/light.js`), which would make a dim light far too dim.
 */
export function engineIntensity(brightness: number, colour: Colour): number {
  const wanted = brightness * INTENSITY_PER_BRIGHTNESS * (TORCH_LUMINANCE / luminance(colour));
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

/** The curve of a cone, as the engine's shader has it: that of `coneShare` in the simulation. */
const SPOT_CURVE = `fn getSpotEffect(lightSpotDir: vec3f, lightInnerConeAngle: f32, lightOuterConeAngle: f32, lightDirNorm: vec3f) -> f32 {
	let cosAngle: f32 = dot(lightDirNorm, lightSpotDir);
	return smoothstep(lightOuterConeAngle, lightInnerConeAngle, cosAngle);
}`;

/**
 * Throws when the engine's chunk for spot lights is not the curve that the simulation counts by, as
 * a new version of the engine could bring. The chunk is the engine's own and stays as it is.
 */
export function checkSpotCurve(chunk: unknown): void {
  const words = (text: string): string => text.trim().replaceAll(/\s+/g, ' ');
  if (typeof chunk !== 'string' || words(chunk) !== words(SPOT_CURVE)) {
    throw new Error('The engine has another curve for a spot light than the simulation');
  }
}

/** Makes the lights on this device fade as in the simulation. Call it before anything is drawn. */
export function fadeAsSimulated(device: pc.GraphicsDevice): void {
  const chunks = pc.ShaderChunks.get(device, pc.SHADERLANGUAGE_WGSL);
  checkSpotCurve(chunks.get('spotPS'));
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

/** A light's brightness as a share of that of its source; 0 for a source that gives no light. */
export function shareOfPlain({ brightness, source }: SimLight): number {
  return source.brightness > 0 ? brightness / source.brightness : 0;
}

/**
 * How tall a flame is drawn, as a share of its plain height. It leaps and sinks with its light,
 * within what looks like fire.
 */
export function flameStretch(light: SimLight): number {
  return Math.min(1.6, Math.max(0.3, shareOfPlain(light)));
}

/** What of an engine light the simulation decides. */
export interface DrawnLight {
  /** Where it is and which way it points. */
  readonly place: pc.GraphNode;
  readonly light: Pick<
    pc.LightComponent,
    | 'color'
    | 'intensity'
    | 'range'
    | 'castShadows'
    | 'shadowIntensity'
    | 'innerConeAngle'
    | 'outerConeAngle'
    | 'volumetricScattering'
  >;
}

/** The type of the engine light that draws a simulated one. */
export function engineType({ cone }: SimLight): 'omni' | 'spot' {
  return cone === null ? 'omni' : 'spot';
}

/**
 * With clustered lighting the engine makes both angles of a spot light this much smaller
 * (`angleShrinkFactor` in `scene/light.js`).
 */
const ENGINE_SHRINKS_ANGLES = 0.99;

/** The way a spot light of the engine shines before it is turned. */
const DOWN = new pc.Vec3(0, -1, 0);

// Room to hand values over: `copyLight` runs every frame, so it allocates nothing.
const colour = new pc.Color();
const axis = new pc.Vec3();
const turn = new pc.Quat();

/**
 * Copies a simulated light to its engine light. `at` is where to draw it, which may be between two
 * ticks. `shadow` is how much of its shadow is drawn, from 0 to 1 (`shadow-budget.ts`), and
 * `drawnShare` how much of its look, by which it lights the fog: no haze hangs where no flame is.
 */
export function copyLight(
  from: SimLight,
  at: Point,
  { place, light }: DrawnLight,
  shadow = 1,
  drawnShare = 1,
): void {
  const { source, brightness, cone, carriedBy, burnsOn } = from;
  place.setLocalPosition(at.x, at.y, at.z);
  colour.r = source.colour[0];
  colour.g = source.colour[1];
  colour.b = source.colour[2];
  light.color = colour;
  light.intensity = engineIntensity(brightness, source.colour);
  light.range = source.reach;
  // The engine draws the shadow of every light with this flag, even of one that is out.
  light.castShadows = source.castsShadows && shadow > 0;
  light.shadowIntensity = shadow;
  const still = carriedBy === null && burnsOn === null;
  const scatter = SCATTER[source.drawnAs] * (still ? 1 : SCATTER_CARRIED);
  light.volumetricScattering = scatter * drawnShare;
  if (cone !== null && source.shape.kind === 'cone') {
    axis.set(cone.axis.x, cone.axis.y, cone.axis.z);
    place.setLocalRotation(turn.setFromDirections(DOWN, axis));
    light.innerConeAngle = source.shape.inner / ENGINE_SHRINKS_ANGLES;
    light.outerConeAngle = source.shape.outer / ENGINE_SHRINKS_ANGLES;
  }
}
