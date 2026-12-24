// Draws the specks: small soft discs of light that face the eye.
import * as pc from 'playcanvas';

import { type Cards, createCards, NUMBERS } from './cards';

const VERTEX = `
varying spot: vec2f;
varying @interpolate(flat) light: vec3f;

@vertex
fn vertexMain(input: VertexInput) -> VertexOutput {
	var output: VertexOutput;
	// first: the middle and the radius. second: the light that it gives.
	let toEye: vec3f = normalize(uniform.view_position - first.xyz);
	let right: vec3f = normalize(vec3f(toEye.z, 0.0, -toEye.x));
	let up: vec3f = cross(toEye, right);
	let place: vec3f = first.xyz + (right * corner.x + up * corner.y) * first.w;
	output.position = uniform.matrix_viewProjection * vec4f(place, 1.0);
	output.spot = corner.xy;
	// The third group is not used here.
	output.light = second.rgb + third.rgb * 0.0;
	return output;
}
`;

const FRAGMENT = `
varying spot: vec2f;
varying @interpolate(flat) light: vec3f;

@fragment
fn fragmentMain(input: FragmentInput) -> FragmentOutput {
	var output: FragmentOutput;
	let soft: f32 = max(0.0, 1.0 - dot(input.spot, input.spot));
	let light: vec3f = input.light * soft * soft;
	// Embers are warm, and the dust of a shaft is cold.
	if (light.r > light.b) { output.color = shownAsFire(light); } else { output.color = shown(light); }
	return output;
}
`;

export interface SpeckView {
  /** Starts the specks of a frame. */
  begin(): void;
  /** Adds one of this radius, in metres, that gives this light, linear. */
  add(x: number, y: number, z: number, size: number, r: number, g: number, b: number): void;
  /** Draws them. None of the three allocates anything. */
  end(): void;
}

/** Draws up to `most` specks. */
export function createSpeckView(app: pc.AppBase, most: number): SpeckView {
  const cards: Cards = createCards(
    app,
    { name: 'specks', vertex: VERTEX, fragment: FRAGMENT },
    most,
  );
  const { numbers } = cards;
  let count = 0;
  return {
    begin: () => {
      count = 0;
    },
    add: (x, y, z, size, r, g, b) => {
      if (count === most) return;
      const i = count * NUMBERS;
      numbers[i] = x;
      numbers[i + 1] = y;
      numbers[i + 2] = z;
      numbers[i + 3] = size;
      numbers[i + 4] = r;
      numbers[i + 5] = g;
      numbers[i + 6] = b;
      count += 1;
    },
    end: () => {
      cards.show(count);
    },
  };
}
