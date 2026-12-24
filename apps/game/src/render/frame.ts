// How the scene is lit beyond its lights, and what the camera makes of it. The numbers come from
// the atmosphere of the room; only what holds in every atmosphere is said here.
import type { Atmosphere } from '@mastema/contracts';
import * as pc from 'playcanvas';

import type { Switch } from '../debug/picture';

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

/**
 * Sets up what every light of the scene shares. Call it before the first light is made. `atlas`
 * is the side of the shadow texture, in pixels, instead of the atmosphere's.
 */
export function setUpLighting(
  { scene }: pc.AppBase,
  { ambient, exposure, shadows }: Atmosphere,
  atlas: number | null,
): void {
  scene.ambientLight = new pc.Color(...ambient);
  scene.exposure = exposure;
  scene.clusteredLightingEnabled = true;
  scene.lighting.shadowsEnabled = true;
  scene.lighting.shadowType = pc.SHADOW_PCF3_32F;
  scene.lighting.shadowAtlasResolution = atlas ?? shadows.atlas;
}

/**
 * Makes the frame that the camera draws. Returns the door through which the numbers of the
 * atmosphere, as they are then, are set anew, without the effects then switched off.
 */
export function createFrame(
  app: pc.AppBase,
  camera: pc.CameraComponent,
  atmosphere: Atmosphere,
  off: readonly Switch[],
): (off: readonly Switch[]) => void {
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
  const set = (left: readonly Switch[]): void => {
    applyAtmosphere(frame, atmosphere, left);
    frame.update();
  };
  set(off);
  return set;
}
