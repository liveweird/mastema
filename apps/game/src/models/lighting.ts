// The lights of the model browser: the presets of those that the room `models` holds, and one lamp
// that the player moves and colours. No engine, so that tests run it in Node.
import type { LightSource } from '@mastema/contracts';
import type { Point } from '@mastema/sim';

import { entry, LIGHT_SOURCES } from '../content';
import type { Switch } from '../debug/picture';

export interface Preset {
  /** As the address names it (`light=`). */
  readonly id: string;
  readonly name: string;
  /** The places in the room's list of the lights that are lit, the lamp aside. */
  readonly lit: readonly number[];
  /** The effects of the picture that it leaves out, on top of those of the page. */
  readonly off: readonly Switch[];
}

/** The first is that of an address that names none. */
export const PRESETS: readonly Preset[] = [
  { id: 'torch', name: 'Torch', lit: [0], off: [] },
  { id: 'brazier', name: 'Brazier', lit: [1], off: [] },
  { id: 'gloom', name: 'Gloom of the catacomb', lit: [2, 3], off: [] },
  // The model in its own colours.
  // From before and, farther off and so weaker, from behind.
  { id: 'daylight', name: 'Plain daylight', lit: [4, 6], off: ['fog', 'vignette', 'grading'] },
];

/** The preset of this id, or the first where there is none. */
export function presetNamed(id: string | null): Preset {
  const found = PRESETS.find((preset) => preset.id === id) ?? PRESETS[0];
  if (!found) throw new Error('There is no preset');
  return found;
}

export interface Lamp {
  /** Where it stands round the figure, in degrees: 0 before it, then on towards +z from +x. */
  readonly round: number;
  /** How high over the floor, in metres. */
  readonly height: number;
  /** Red, green and blue as `rrggbb`. */
  readonly colour: string;
  /** Its brightness, in percent of that of its source. */
  readonly percent: number;
}

/** The lamp's place in the room's list, how far off a figure it stands, and what its sliders do. */
export const LAMP = {
  at: 5,
  far: 1.6,
  height: { least: 0.2, most: 4 },
  percent: { least: 10, most: 200 },
} as const;

/** The lamp as it is first lit. */
export const DEFAULT_LAMP: Lamp = { round: 30, height: 2, colour: 'ffffff', percent: 100 };

/** Which way the figure faces, in degrees from +x towards +z: a little aside of the camera. */
export const STAGE_FACING = 30;

/** What the lamp goes round, and how far off, in metres. */
export interface Around {
  readonly x: number;
  readonly z: number;
  readonly far: number;
}

const FIGURE: Around = { x: 0, z: 0, far: LAMP.far };

export function lampPlace({ round, height }: Lamp, { x, z, far }: Around = FIGURE): Point {
  const angle = ((STAGE_FACING + round) * Math.PI) / 180;
  return { x: x + far * Math.cos(angle), y: height, z: z + far * Math.sin(angle) };
}

/**
 * The colour at its full value, and white for black: the picture divides by how bright a colour
 * looks, and `percent` alone says how bright the lamp is.
 */
function fullColour(written: string): LightSource['colour'] {
  const [red, green, blue] = [0, 2, 4].map((at) => parseInt(written.slice(at, at + 2), 16));
  const most = Math.max(red ?? 0, green ?? 0, blue ?? 0);
  if (!(most > 0)) return [1, 1, 1];
  return [(red ?? 0) / most, (green ?? 0) / most, (blue ?? 0) / most];
}

/** The source of the lamp as it is set. */
export function lampSource({ colour, percent }: Lamp): LightSource {
  const source = entry(LIGHT_SOURCES, 'lamp');
  return { ...source, colour: fullColour(colour), brightness: (source.brightness * percent) / 100 };
}
