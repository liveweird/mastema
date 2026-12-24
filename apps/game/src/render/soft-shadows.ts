// Shadows with soft edges. A flame is not a point, so an edge near what throws it is sharp, and one
// far from it is soft. The engine has this for a single spot light, but not for lights that shine
// every way and share one texture, so its widest filter for those is replaced here.
import * as pc from 'playcanvas';

/** The filter of the engine whose place this takes. `plain` uses a narrower one, which stays. */
export const SOFT_SHADOWS = pc.SHADOW_PCF5_32F;

/** The line of the engine that is replaced: the end of its filter for a light that shines every way. */
const ENGINE_FILTER =
  'return getShadowPCF5x5(shadowMap, shadowMapSampler, shadowCoord, shadowParams);';
const ENGINE_START = 'fn getShadowOmniClusteredPCF5(';
const ENGINE_GUARD = '#if defined(CLUSTER_SHADOW_TYPE_PCF5)';

/** The names of the uniform that holds the radius of a flame, in metres. */
const FLAME = 'softShadowFlame';

/** The softest and the sharpest that an edge can be, as an angle seen from the light, in radians. */
const WIDEST = 0.045;
const NARROWEST = 0.0045;

/**
 * How many places around the middle are asked whether something is in the way, and how many the edge
 * is made of. The middle is asked too, or a thin thing such as a blade slips between the others and
 * its shadow has holes.
 */
const SEARCHED = 8;
const FILTERED = 14;

/**
 * First it asks around the way to the light how far off what blocks it is. The further that is from
 * the lit surface, the wider the edge. Every place is found by its direction, so that an edge runs
 * on where one of the six faces of a light's shadow ends. The places turn from pixel to pixel, which
 * makes a fine grain of what would else be steps.
 */
const FILTER = `
uniform ${FLAME}: f32;
fn softShadowPlace(index: i32, count: f32, turn: f32) -> vec2f {
	let angle: f32 = f32(index) * 2.399963 + turn;
	return sqrt((f32(index) + 0.5) / count) * vec2f(cos(angle), sin(angle));
}
fn getSoftShadow(shadowMap: texture_depth_2d, shadowMapSampler: sampler_comparison, shadowParams: vec4f, viewport: vec3f, edgePixels: f32, lightDir: vec3f, depth: f32) -> f32 {
	let far: f32 = length(lightDir);
	let way: vec3f = lightDir / far;
	let side: vec3f = normalize(cross(way, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(way.y) > 0.9)));
	let up: vec3f = cross(side, way);
	let turn: f32 = 6.283185 * fract(52.9829189 * fract(dot(floor(pcPosition.xy), vec2f(0.06711056, 0.00583715))));
	var blocked: f32 = 0.0;
	var sum: f32 = 0.0;
	for (var i: i32 = 0; i <= ${String(SEARCHED)}; i = i + 1) {
		var to: vec2f = vec2f(0.0);
		if (i > 0) { to = softShadowPlace(i - 1, ${SEARCHED.toFixed(1)}, turn) * ${WIDEST.toFixed(4)}; }
		let uv: vec2f = getCubemapAtlasCoordinates(viewport, edgePixels, shadowParams.x, way + side * to.x + up * to.y);
		let there: f32 = textureLoad(shadowMap, vec2i(uv * shadowParams.x), 0);
		if (there < depth) {
			blocked = blocked + 1.0;
			sum = sum + there;
		}
	}
	if (blocked == 0.0) { return 1.0; }
	if (blocked == ${(SEARCHED + 1).toFixed(1)}) { return 0.0; }
	let blocker: f32 = max(sum / blocked, 0.0001);
	let wide: f32 = clamp(uniform.${FLAME} * (depth - blocker) / (blocker * far), ${NARROWEST.toFixed(4)}, ${WIDEST.toFixed(4)});
	var lit: f32 = 0.0;
	for (var i: i32 = 0; i < ${String(FILTERED)}; i = i + 1) {
		let to: vec2f = softShadowPlace(i, ${FILTERED.toFixed(1)}, turn) * wide;
		let uv: vec2f = getCubemapAtlasCoordinates(viewport, edgePixels, shadowParams.x, way + side * to.x + up * to.y);
		lit = lit + textureSampleCompareLevel(shadowMap, shadowMapSampler, uv, depth);
	}
	return lit / ${FILTERED.toFixed(1)};
}
`;

/**
 * The engine's shader for the shadows of clustered lights, with soft edges in place of its widest
 * filter. It throws when the engine has another shader than the one known here.
 */
export function withSoftShadows(chunk: unknown): string {
  const text = typeof chunk === 'string' ? chunk : '';
  if (text.includes(FLAME)) return text;
  const start = text.indexOf(ENGINE_START);
  const guard = text.lastIndexOf(ENGINE_GUARD, start);
  const line = text.indexOf(ENGINE_FILTER, start);
  if (start < 0 || guard < 0 || line < 0 || line > text.indexOf('}', start)) {
    throw new Error('The engine filters the shadows of its lights in another way than before');
  }
  const inner = guard + ENGINE_GUARD.length;
  return (
    text.slice(0, inner) +
    FILTER +
    text.slice(inner, line) +
    'return getSoftShadow(shadowMap, shadowMapSampler, shadowParams, omniAtlasViewport, shadowEdgePixels, lightDir, shadowZ);' +
    text.slice(line + ENGINE_FILTER.length)
  );
}

/** Makes soft shadows ready on this device, thrown by flames of this radius in metres. */
export function setFlameRadius(device: pc.GraphicsDevice, radius: number): void {
  const chunks = pc.ShaderChunks.get(device, pc.SHADERLANGUAGE_WGSL);
  chunks.set('clusteredLightShadowsPS', withSoftShadows(chunks.get('clusteredLightShadowsPS')));
  device.scope.resolve(FLAME).setValue(radius);
}
