// Lifts a figure off the floor behind it: a little even light on all of it and a rim about its
// outline, in its own colours. Both go by the light level where it stands, so in the dark there is
// neither, and they say nothing of what it does.
import * as pc from 'playcanvas';

/** What every side of a figure gets at a light level of 1, and what its outline gets on top. */
const EVEN = 0.3;
const RIM = 1.6;

/** The line of the engine's shader after which all light on a surface is known. */
const LIGHT_IS_KNOWN = 'finalRgb = finalRgb + litArgs_emission;';

const LIFT = `${LIGHT_IS_KNOWN}
	let turnedAway: f32 = 1.0 - saturate(dot(dViewDirW, litArgs_worldNormal));
	finalRgb = finalRgb + litArgs_albedo * uniform.figure_light * (${EVEN.toFixed(3)} + ${RIM.toFixed(3)} * turnedAway * turnedAway * turnedAway);`;

/** The engine's last step of the light on a surface, with the lift. Throws when it is another. */
export function withLift(chunk: unknown): string {
  if (typeof chunk !== 'string' || !chunk.includes(LIGHT_IS_KNOWN)) {
    throw new Error('The engine ends its light on a surface in another way than before');
  }
  return chunk.replace(LIGHT_IS_KNOWN, LIFT);
}

/** Gives a material the lift. It has none until `liftBy` is called. */
export function liftable(device: pc.GraphicsDevice, material: pc.StandardMaterial): void {
  const plain = pc.ShaderChunks.get(device, pc.SHADERLANGUAGE_WGSL);
  const own = material.shaderChunks.wgsl;
  // Written against the engine as it is, and `withLift` throws when that changes.
  material.shaderChunks.version = '2.25';
  own.set('litUserDeclarationPS', 'uniform figure_light: f32;');
  own.set('endPS', withLift(plain.get('endPS')));
  material.setParameter('figure_light', 0);
}

/** Lifts a figure by the light level where it stands. */
export function liftBy(materials: readonly pc.StandardMaterial[], level: number): void {
  const share = Math.min(1, Math.max(0, level));
  for (let i = 0; i < materials.length; i++) materials[i]?.setParameter('figure_light', share);
}
