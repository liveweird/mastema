// The patch of a thing that warms (docs/design/look.md, "Things that burn"): it chars and glows from
// the side of the flame that warms it, and the rest of the wood keeps its own look. A material so
// marked takes three numbers, of its mesh:
//   charAt    where the patch begins, in the world, and how far it has spread, in metres; 0 is none
//   charWood  the colour that charred wood keeps of its own, and how much the patch has charred
//   charGlow  what the embers of the patch give off, and how charred the thing is all over
import * as pc from 'playcanvas';

const NUMBERS = `
uniform charAt: vec4f;
uniform charWood: vec4f;
uniform charGlow: vec4f;
/** How much of this pixel the patch has taken. */
var<private> charShare: f32;
/** A number from 0 to 1 at each place of the world, smooth between whole steps. */
fn charNoise(at: vec3f) -> f32 {
	let cell: vec3f = floor(at);
	let way: vec3f = smoothstep(vec3f(0.0), vec3f(1.0), fract(at));
	var sum: f32 = 0.0;
	for (var corner: i32 = 0; corner < 8; corner = corner + 1) {
		let side: vec3f = vec3f(f32(corner & 1), f32((corner >> 1) & 1), f32((corner >> 2) & 1));
		let weight: vec3f = mix(vec3f(1.0) - way, way, side);
		let seed: f32 = dot(cell + side, vec3f(12.9898, 78.233, 37.719));
		sum = sum + weight.x * weight.y * weight.z * fract(sin(seed) * 43758.5453);
	}
	return sum;
}
`;

/**
 * The patch spreads from its place, ragged at its edge. A pixel of it is as charred as the more of
 * the whole thing and of the patch, whose char is already in the colour of the mesh as far as the
 * thing is charred all over.
 */
const CHARS = `charShare = 0.0;
	if (uniform.charAt.w > 0.0) {
		let ragged: f32 = (charNoise(vPositionW * 6.0) - 0.5) * 0.18;
		let far: f32 = distance(vPositionW, uniform.charAt.xyz) + ragged;
		charShare = 1.0 - smoothstep(uniform.charAt.w * 0.7, uniform.charAt.w, far);
		let all: f32 = uniform.charGlow.w;
		let wood: vec3f = uniform.charWood.rgb;
		let here: f32 = max(all, charShare * uniform.charWood.w);
		let painted: vec3f = max(mix(vec3f(1.0), wood, all), vec3f(0.001));
		dAlbedo = dAlbedo * mix(vec3f(1.0), wood, here) / painted;
	}`;

/** Embers lie in it in flecks over a faint heat, and leave it a rim that is charred alone. */
const GLOWS = `if (charShare > 0.0) {
		let fleck: f32 = smoothstep(0.45, 0.8, charNoise(vPositionW * 18.0));
		dEmission = dEmission + uniform.charGlow.rgb * charShare * charShare * (0.6 + 0.6 * fleck);
	}`;

/** `getAlbedo` is kept as `getWholeAlbedo`. */
const kept = (name: string): string => name.replace('get', 'getWhole');

/**
 * A chunk of the engine that has `name` run, and then `after`. It throws when the engine has another
 * shader than the one known here.
 */
export function withChar(chunk: unknown, name: string, after: string): string {
  const head = `fn ${name}() {`;
  if (typeof chunk !== 'string' || !chunk.includes(head)) {
    throw new Error(`The engine has no '${name}' as before`);
  }
  return `${chunk.replace(head, `fn ${kept(name)}() {`)}
${head}
	${kept(name)}();
	${after}
}
`;
}

/** Marks a material as that of a thing that can char from one side. */
export function markToChar(device: pc.GraphicsDevice, material: pc.Material): void {
  const engine = pc.ShaderChunks.get(device, pc.SHADERLANGUAGE_WGSL);
  const own = material.getShaderChunks(pc.SHADERLANGUAGE_WGSL);
  // Until the view gives a mesh its own.
  for (const name of ['charAt', 'charWood', 'charGlow']) material.setParameter(name, [0, 0, 0, 0]);
  material.shaderChunksVersion = '2.25';
  own.set('diffusePS', NUMBERS + withChar(engine.get('diffusePS'), 'getAlbedo', CHARS));
  own.set('emissivePS', withChar(engine.get('emissivePS'), 'getEmission', GLOWS));
}
