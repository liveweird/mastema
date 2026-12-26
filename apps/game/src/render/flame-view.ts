// Draws the flames: a card for each tongue, upright on what burns and turned to the eye about its own
// height. The shader makes the fire out of a noise that rises through the card.
import type { Point } from '@mastema/sim';
import * as pc from 'playcanvas';

import type { Tongue } from '../scene/light-looks';
import { type Cards, createCards, NUMBERS } from './cards';
import { type FlameShown, flameAt } from './flames';

/** How much wider and higher the card is than its flame, for what licks out of it. */
const MARGIN = { side: 1.7, top: 1.2 } as const;

const VERTEX = `
varying spot: vec2f;
varying @interpolate(flat) shape: vec4f;
varying @interpolate(flat) light: vec4f;

@vertex
fn vertexMain(input: VertexInput) -> VertexOutput {
	var output: VertexOutput;
	// first: the foot, and how far the noise has risen. second: width, height, lean, strength.
	// third: the colour of the light, and the seed.
	let toEye: vec2f = uniform.view_position.xz - first.xz;
	let right: vec3f = normalize(vec3f(toEye.y, 0.0, -toEye.x));
	let up: f32 = (corner.y * 0.5 + 0.5) * ${MARGIN.top.toFixed(3)};
	let side: f32 = corner.x * 0.5 * ${MARGIN.side.toFixed(3)} * second.x + second.z * up * up;
	let place: vec3f = first.xyz + right * side + vec3f(0.0, up * second.y, 0.0);
	output.position = uniform.matrix_viewProjection * vec4f(place, 1.0);
	output.spot = vec2f(corner.x * ${MARGIN.side.toFixed(3)}, up);
	output.shape = vec4f(second.y / second.x, first.w, third.w, second.w);
	output.light = vec4f(third.xyz, 0.0);
	return output;
}
`;

// The lattice of the noise is hashed with whole numbers, which every graphics card counts alike.
const FRAGMENT = `
varying spot: vec2f;
varying @interpolate(flat) shape: vec4f;
varying @interpolate(flat) light: vec4f;

fn lattice(cell: vec2i, salt: u32) -> f32 {
	var bits: u32 = u32(cell.x & 255) * 374761393u + u32(cell.y & 255) * 668265263u + salt * 2246822519u;
	bits = (bits ^ (bits >> 13u)) * 1274126177u;
	bits = (bits ^ (bits >> 15u)) * 2654435761u;
	return f32((bits ^ (bits >> 16u)) & 0xffffu) / 65535.0;
}

fn noise(at: vec2f, salt: u32) -> f32 {
	let cell: vec2f = floor(at);
	let part: vec2f = at - cell;
	let ease: vec2f = part * part * (3.0 - 2.0 * part);
	let base: vec2i = vec2i(cell);
	return mix(
		mix(lattice(base, salt), lattice(base + vec2i(1, 0), salt), ease.x),
		mix(lattice(base + vec2i(0, 1), salt), lattice(base + vec2i(1, 1), salt), ease.x),
		ease.y);
}

@fragment
fn fragmentMain(input: FragmentInput) -> FragmentOutput {
	var output: FragmentOutput;
	let slender: f32 = input.shape.x;
	let rise: f32 = input.shape.y;
	let salt: u32 = u32(input.shape.z);
	let up: f32 = input.spot.y;

	// In widths of the flame, so that the turmoil is as fine in a tall flame as in a low one.
	let at: vec2f = vec2f(input.spot.x * 0.5, up * slender);
	let coarse: f32 = noise(vec2f(at.x * 2.1 + 40.0, at.y * 1.3 + 256.0 - rise), salt);
	let fine: f32 = noise(vec2f(at.x * 4.6 + 80.0, at.y * 2.7 + 512.0 - 2.0 * rise), salt + 1u);
	let wild: f32 = coarse * 0.65 + fine * 0.35;

	// The tongue wavers more the higher it gets.
	let across: f32 = abs(input.spot.x + (wild - 0.5) * 2.2 * up);
	// Narrow at its foot, widest at a quarter of its height, and drawn out to a tip.
	let half: f32 = 0.25 + 0.75 * smoothstep(-0.08, 0.24, up);
	let outline: f32 = half * pow(max(0.0, 1.0 - up * 0.92), 0.85);
	// How deep inside the fire this is. The noise eats holes into its upper part.
	let depth: f32 = 1.0 - across / max(outline, 0.001) - max(0.0, up - 0.3) * (1.0 - wild) * 1.15;

	let body: f32 = smoothstep(0.0, 0.42, depth);
	let core: f32 = smoothstep(0.25, 0.95, depth) * (1.0 - 0.55 * up);
	// Where it leaves the fuel it is thin.
	let foot: f32 = smoothstep(0.0, 0.34, up);
	// Its last licks thin out into the air.
	let tip: f32 = 1.0 - smoothstep(0.55, 1.1, up);

	// Fire is hottest inside: from a deep and dim rim over the colour of the light to a small heart
	// that is paler. Only the heart may be bright, or the curve of the screen turns it all white.
	let colour: vec3f = input.light.rgb * vec3f(1.0, 1.1, 0.8);
	let rim: vec3f = pow(colour, vec3f(1.8));
	let heart: vec3f = pow(colour, vec3f(0.5));
	let hot: f32 = core * core * core;
	let fire: vec3f = (rim * body * 0.5 + colour * core * 0.8 + heart * hot * 2.2) * (0.35 + 1.2 * wild);
	output.color = shownAsFire(fire * foot * tip * input.shape.w);
	return output;
}
`;

export interface FlameView {
  /** Starts the flames of a frame, after so many seconds of the fight. */
  begin(seconds: number): void;
  /**
   * Adds a tongue at a light. `stretch` is its height as a share of its plain one, `share` the
   * brightness of its light as a share of its plain one, and `colour` that of the light, linear.
   * `seed` is a whole number of its own, so that no two waver alike. `blown` leans its tip that far
   * to the right of the picture, in metres. `drawn` is the share of its light that is drawn, for
   * one at what is faint.
   */
  add(
    tongue: Tongue,
    light: Point,
    colour: pc.Color,
    stretch: number,
    share: number,
    seed: number,
    blown?: number,
    drawn?: number,
  ): void;
  /** Draws them. None of the three allocates anything. */
  end(): void;
}

/** Draws up to `most` tongues. */
export function createFlameView(app: pc.AppBase, most: number): FlameView {
  const cards: Cards = createCards(
    app,
    { name: 'flames', vertex: VERTEX, fragment: FRAGMENT },
    most,
  );
  const { numbers } = cards;
  const now: FlameShown = { foot: 0, width: 0, height: 0, lean: 0, rise: 0 };
  let count = 0;
  let time = 0;
  return {
    begin: (seconds) => {
      count = 0;
      time = seconds;
    },
    add: (tongue, light, colour, stretch, share, seed, blown = 0, drawn = 1) => {
      if (count === most) return;
      flameAt(tongue, stretch, time, seed, now);
      const i = count * NUMBERS;
      numbers[i] = light.x + tongue.at.x;
      numbers[i + 1] = light.y + now.foot;
      numbers[i + 2] = light.z + tongue.at.z;
      numbers[i + 3] = now.rise;
      numbers[i + 4] = now.width;
      numbers[i + 5] = now.height;
      numbers[i + 6] = now.lean + blown;
      numbers[i + 7] = tongue.glow * Math.min(1.3, 0.4 + 0.6 * share) * drawn;
      numbers[i + 8] = colour.r;
      numbers[i + 9] = colour.g;
      numbers[i + 10] = colour.b;
      numbers[i + 11] = seed;
      count += 1;
    },
    end: () => {
      cards.show(count);
    },
  };
}
