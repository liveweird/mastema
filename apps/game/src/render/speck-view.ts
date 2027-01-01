// Draws the specks: small soft discs of light that face the eye.
import type { Point } from '@mastema/sim';
import * as pc from 'playcanvas';

import { type Cards, createCards, NUMBERS } from './cards';
import { burstAt, type EmberSpace, emberAt, type SpeckShown } from './specks';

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

/** How strongly an ember glows. */
const EMBER_GLOW = 6;

/** Where the embers of a fire are thrown up from, and what becomes of them. */
export interface EmbersShown {
  readonly count: number;
  readonly space: EmberSpace;
  /** A whole number of this fire's own, so that no two throw up the same. */
  readonly seed: number;
  readonly at: Point;
  /** The colour of the fire, linear. */
  readonly colour: pc.Color;
  /** How brightly they glow, as a share of what is plain. */
  readonly share: number;
  /** Where what moves leaves them behind: the way it goes, and how far. None stays where it is. */
  readonly along?: { readonly x: number; readonly z: number };
  readonly trail?: number;
}

// Scratch, made once, for every frame goes through here.
const speck: SpeckShown = { x: 0, y: 0, z: 0, size: 0, strength: 0, age: 0 };

/** Adds the embers of one fire, after so many seconds of the fight. It allocates nothing. */
export function addEmbers(view: SpeckView, embers: EmbersShown, seconds: number): void {
  const { count, space, seed, at, colour, share, along, trail = 0 } = embers;
  for (let i = 0; i < count; i++) {
    const { strength, size, age } = emberAt(space, seed, i, seconds, speck);
    if (strength <= 0) continue;
    const light = strength * share * EMBER_GLOW;
    // It cools to a deeper colour.
    const deep = 1.25 + 0.5 * age;
    const behind = trail * age * 4;
    view.add(
      at.x + speck.x - (along?.x ?? 0) * behind,
      at.y + speck.y,
      at.z + speck.z - (along?.z ?? 0) * behind,
      size,
      colour.r ** deep * light,
      colour.g ** deep * light,
      colour.b ** deep * light,
    );
  }
}

/** What bursts out of a thing that a blow scatters. */
export interface BurstShown {
  readonly count: number;
  /** How far from it the embers fly at the most, on the floor, in metres. */
  readonly reach: number;
  /** A whole number of this one's own, so that no two burst the same. */
  readonly seed: number;
  /** Where its flame was. */
  readonly at: Point;
  /** How far over that they rise at the most, in metres: they end under a floor above. */
  readonly top: number;
  /** The colour of its fire, linear. */
  readonly colour: pc.Color;
  /** How brightly they glow, as a share of what is plain. */
  readonly share: number;
}

/** Adds the embers of a burst of which `past` of its time has passed. It allocates nothing. */
export function addBurst(view: SpeckView, burst: BurstShown, past: number): void {
  const { count, reach, seed, at, top, colour, share } = burst;
  for (let i = 0; i < count; i++) {
    const { x, y, z, strength, size, age } = burstAt(reach, seed, i, past, speck);
    if (strength <= 0) continue;
    const light = strength * share * EMBER_GLOW;
    const deep = 1.25 + 0.5 * age;
    view.add(
      at.x + x,
      at.y + Math.min(top, y),
      at.z + z,
      size,
      colour.r ** deep * light,
      colour.g ** deep * light,
      colour.b ** deep * light,
    );
  }
}
