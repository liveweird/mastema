// How the scene is lit beyond its lights, and what the camera makes of it. The numbers come from
// the atmosphere of the room; only what holds in every atmosphere is said here.
import type { Atmosphere, Feel } from '@mastema/contracts';
import * as pc from 'playcanvas';

import type { Switch } from '../debug/picture';
import { BEAM_SHOWS } from './beam';
import { COAL_MARK, FIGURE_MARK } from './fire-mark';
import { setFlameRadius, SOFT_SHADOWS } from './soft-shadows';

const TONE_MAPPINGS: Readonly<Record<Atmosphere['toneMapping'], number>> = {
  linear: pc.TONEMAP_LINEAR,
  aces: pc.TONEMAP_ACES,
  agx: pc.TONEMAP_AGX,
};

const OCCLUSIONS: Readonly<Record<Atmosphere['occlusion'], string>> = {
  none: pc.SSAOTYPE_NONE,
  lighting: pc.SSAOTYPE_LIGHTING,
  combine: pc.SSAOTYPE_COMBINE,
};

/** What of the engine's camera frame an atmosphere sets. */
export interface DrawnFrame {
  readonly rendering: Pick<pc.CameraFrame['rendering'], 'toneMapping'>;
  readonly bloom: Pick<pc.CameraFrame['bloom'], 'enabled' | 'intensity'>;
  readonly ssao: Pick<pc.CameraFrame['ssao'], 'enabled' | 'type'>;
  readonly volumetricFog: Pick<
    pc.CameraFrame['volumetricFog'],
    'enabled' | 'density' | 'heightFalloff' | 'tint' | 'localIntensity' | 'localSteps' | 'scale'
  >;
  readonly vignette: Pick<pc.CameraFrame['vignette'], 'enabled' | 'intensity'>;
  readonly grading: Pick<pc.CameraFrame['grading'], 'enabled' | 'saturation' | 'contrast'>;
}

/** Writes an atmosphere into a frame, without the effects that are switched off. */
export function applyAtmosphere(
  frame: DrawnFrame,
  { toneMapping, bloom, occlusion, fog, vignette, saturation, contrast }: Atmosphere,
  off: readonly Switch[],
): void {
  const on = (name: Switch): boolean => !off.includes(name);
  frame.rendering.toneMapping = TONE_MAPPINGS[toneMapping];
  frame.bloom.enabled = on('bloom');
  frame.bloom.intensity = bloom;
  frame.ssao.enabled = on('occlusion');
  frame.ssao.type = OCCLUSIONS[occlusion];
  const drawn = frame.volumetricFog;
  drawn.enabled = on('fog') && fog.density > 0;
  drawn.density = fog.density;
  drawn.heightFalloff = fog.heightFalloff;
  drawn.tint.set(...fog.tint);
  drawn.localIntensity = fog.localLight;
  drawn.localSteps = fog.steps;
  drawn.scale = fog.resolution;
  frame.vignette.enabled = on('vignette');
  frame.vignette.intensity = vignette;
  // Left out when it changes nothing, for the shader would still round.
  frame.grading.enabled = on('grading') && (saturation !== 1 || contrast !== 1);
  frame.grading.saturation = saturation;
  frame.grading.contrast = contrast;
}

/** A frame as far as an atmosphere and a head wound set it. */
export type WoundFrame = DrawnFrame & {
  readonly dof: Pick<
    pc.CameraFrame['dof'],
    'enabled' | 'nearBlur' | 'highQuality' | 'focusDistance' | 'focusRange' | 'blurRadius'
  >;
};

/**
 * How deep the sharp part of the picture is while nothing may blur, in metres, half of it before the
 * camera: far more than the camera sees.
 */
const NOTHING_BLURRED = 1000;
/** Too little to be seen, and enough for the engine to build the shader that darkens. */
const NOTHING_DARKENED = 1e-6;

/**
 * Writes what a wounded head adds to an atmosphere: the blur and the darker edge, while he is `hurt`
 * and the switch `blur` is on. `warm` builds both and shows neither, for the engine builds what they
 * need when it first draws with them, which takes a few frames' time.
 */
export function applyWound(
  frame: WoundFrame,
  { vignette }: Atmosphere,
  { blur, sharp, darken }: Feel['view']['lostSight'],
  { hurt, warm }: { readonly hurt: boolean; readonly warm: boolean },
  off: readonly Switch[],
): void {
  const on = !off.includes('blur');
  const shows = on && hurt;
  const { dof } = frame;
  dof.enabled = shows || (on && warm);
  frame.vignette.intensity = vignette;
  if (shows) frame.vignette.intensity += darken;
  else if (dof.enabled) frame.vignette.intensity = Math.max(vignette, NOTHING_DARKENED);
  if (!dof.enabled) return;
  dof.nearBlur = true;
  // The engine's own choice blurs 16 times as many points.
  dof.highQuality = false;
  dof.focusRange = shows ? sharp : NOTHING_BLURRED;
  dof.blurRadius = blur;
  // While he is hurt, `focus` says it each frame.
  if (!shows) dof.focusDistance = 0;
}

/** How the shadows of a room are drawn. */
export interface ShadowSetUp {
  /** The side of the shadow texture, in pixels, instead of the atmosphere's. */
  readonly atlas: number | null;
  /** How many lights of the room can cast a shadow. */
  readonly casters: number;
  readonly off: readonly Switch[];
}

/**
 * How many fields the shadow texture has along each side: enough for every light that may cast at
 * once. Left alone, the engine divides it anew whenever that number changes, and then every shadow
 * of the room turns sharper or softer at once.
 */
export function atlasSplit(casters: number, most: number): number {
  return Math.max(1, Math.ceil(Math.sqrt(Math.min(casters, most))));
}

/** Sets up what every light of the scene shares. Call it before the first light is made. */
export function setUpLighting(
  { scene, graphicsDevice }: pc.AppBase,
  { ambient, exposure, shadows }: Atmosphere,
  { atlas, casters, off }: ShadowSetUp,
): void {
  scene.ambientLight = new pc.Color(...ambient);
  scene.exposure = exposure;
  scene.clusteredLightingEnabled = true;
  scene.lighting.shadowsEnabled = !off.includes('shadows');
  const soft = shadows.flameRadius > 0 && !off.includes('soft');
  if (soft) setFlameRadius(graphicsDevice, shadows.flameRadius);
  scene.lighting.shadowType = soft ? SOFT_SHADOWS : pc.SHADOW_PCF3_32F;
  scene.lighting.shadowAtlasResolution = atlas ?? shadows.atlas;
  scene.lighting.atlasSplit = [atlasSplit(casters, shadows.lights)];
}

/** The line of the engine's fog that gives a spot light its cone. */
const CONE_IN_FOG =
  'atten = atten * getSpotEffect(uniform.uVolLightDir.xyz, uniform.uVolLightSpot.x, uniform.uVolLightSpot.y, lightDirNorm);';

/**
 * The engine's shader for lights in the fog, with beams that come out of the dark (`beam.ts`). It
 * throws when the engine has another shader than the one known here.
 */
export function withSoftBeams(chunk: unknown): string {
  if (typeof chunk !== 'string' || !chunk.includes(CONE_IN_FOG)) {
    throw new Error('The engine draws the beam of a spot light in another way than before');
  }
  const { from, whole } = BEAM_SHOWS;
  const soft = `${CONE_IN_FOG}
				atten = atten * smoothstep(${from.toFixed(3)}, ${whole.toFixed(3)}, dot(lightVec, uniform.uVolLightDir.xyz));`;
  // It is asked again whenever the fog is set anew, and the engine may not have put its own back.
  return chunk.includes(soft) ? chunk : chunk.replace(CONE_IN_FOG, soft);
}

/**
 * A grain of less than one step of the screen. The screen has 256 steps of brightness, and in dark
 * fog each is wide enough to be seen as a band. The grain is always the same, and black stays black.
 */
const DITHER = `
fn applyDither(color: vec3f, uv: vec2f) -> vec3f {
	let grain: f32 = fract(52.9829189 * fract(dot(floor(pcPosition.xy), vec2f(0.06711056, 0.00583715))));
	return color + vec3f((grain - 0.5) * 0.998 / 255.0);
}
`;

/**
 * How many times its colour a figure has before the grading, which leaves a share of that. More, and
 * steel turns orange by a torch, as the stone would.
 */
const FIGURE_KEEPS = 2.5;

/**
 * Fire and figures keep colour where the grading takes most of it from the stone. They are known by
 * their alpha (fire-mark.ts). The hotter a fire is, the paler it may turn. Coals keep more than
 * flames: their red would turn pink.
 */
const FIRE_COLOUR = `
fn applyFireColour(color: vec4f, uv: vec2f) -> vec4f {
	let fire: f32 = saturate(color.a - 1.0);
	let coal: f32 = step(${(COAL_MARK / 2).toFixed(1)}, color.a);
	let light: f32 = dot(color.rgb, vec3f(0.2126, 0.7152, 0.0722));
	let figure: f32 = saturate((1.0 - color.a) / ${(1 - FIGURE_MARK).toFixed(2)});
	let kept: f32 = 1.0 + fire * mix(2.0, 0.42, smoothstep(0.3, 1.8, light)) + 0.8 * coal + ${(FIGURE_KEEPS - 1).toFixed(2)} * figure;
	return vec4f(vec3f(light) + (color.rgb - vec3f(light)) * kept, 1.0);
}
`;

/** The frame that the camera draws. */
export interface Frame {
  /**
   * Sets the numbers of the atmosphere and of a wound, as they are then, anew, without the effects
   * then switched off.
   */
  readonly set: (off: readonly Switch[]) => void;
  /** Whether a wound narrows the player's sight. */
  readonly wounded: (hurt: boolean) => void;
  /**
   * Builds the blur of a wound into the frame, none of which shows, until the function that it gives
   * is called: for the build before the run (built.ts).
   */
  readonly warm: () => () => void;
  /** Whether the blur is in the frame now. */
  readonly blurred: () => boolean;
  /** While it does: how far from the camera he stands, in metres. It allocates nothing. */
  readonly focus: (depth: number) => void;
  /**
   * The height from which the fog thins upwards, in metres: that of what the camera looks at, so
   * that a higher storey is as hazy as the lowest. It allocates nothing.
   */
  readonly fogBase: (height: number) => void;
}

/** Makes the frame that the camera draws. `wound` is what a head wound adds to it. */
export function createFrame(
  app: pc.AppBase,
  camera: pc.CameraComponent,
  atmosphere: Atmosphere,
  off: readonly Switch[],
  wound: Feel['view']['lostSight'],
): Frame {
  const frame = new pc.CameraFrame(app, camera);
  frame.rendering.samples = 4;
  const fog = frame.volumetricFog;
  // Only the local lights light the fog: there is no sun underground.
  fog.light = null;
  fog.localOmniLights = true;
  fog.localSpotLights = true;
  // Fog must not glow by itself, or the darkness turns grey.
  fog.ambientIntensity = 0;
  fog.heightBase = 0;
  fog.maxDistance = camera.farClip;
  const device = app.graphicsDevice;
  const chunks = pc.ShaderChunks.get(device, pc.SHADERLANGUAGE_WGSL);
  const dither = new pc.CameraFrameEffect(device, 'dither', {
    slot: pc.COMPOSESLOT_OUTPUT,
    wgsl: DITHER,
  });
  const fire = new pc.CameraFrameEffect(device, 'fireColour', {
    slot: pc.COMPOSESLOT_SCENE,
    wgsl: FIRE_COLOUR,
  });
  // The engine's own formats have no alpha to mark fire in.
  const formats = frame.rendering.renderFormats;
  let left = off;
  let hurt = false;
  let warm = false;
  const apply = (): void => {
    applyAtmosphere(frame, atmosphere, left);
    applyWound(frame, atmosphere, wound, { hurt, warm }, left);
    // Only a grading that takes colour away has anything to give back.
    const pale =
      frame.grading.enabled && atmosphere.saturation < 1 && !left.includes('fire-colour');
    frame.rendering.renderFormats = pale ? [pc.PIXELFORMAT_RGBA16F] : formats;
    if (!pale) frame.removeEffect(fire);
    else if (!frame.getEffect('fireColour')) frame.addEffect(fire);
    if (left.includes('dither')) frame.removeEffect(dither);
    else if (!frame.getEffect('dither')) frame.addEffect(dither);
    frame.update();
    // The engine puts its shader here whenever it makes the fog, just now, and compiles it for the
    // first frame.
    if (fog.enabled) {
      chunks.set('volumetricFogLocalPS', withSoftBeams(chunks.get('volumetricFogLocalPS')));
    }
  };
  apply();
  return {
    warm: () => {
      warm = true;
      apply();
      return () => {
        warm = false;
        apply();
      };
    },
    set: (next) => {
      left = next;
      apply();
    },
    wounded: (next) => {
      hurt = next;
      apply();
    },
    blurred: () => frame.dof.enabled,
    // The effect alone, not the frame: the frame would build its options anew.
    focus: (depth) => {
      const { dof } = frame;
      if (!dof.enabled) return;
      dof.focusDistance = depth;
      dof.focusRange = wound.sharp;
      dof.blurRadius = wound.blur;
      dof.update();
    },
    // The effect alone, as for the focus. While it is off, `frame.update` hands the height on.
    fogBase: (height) => {
      if (fog.heightBase === height) return;
      fog.heightBase = height;
      if (fog.enabled) fog.update();
    },
  };
}
