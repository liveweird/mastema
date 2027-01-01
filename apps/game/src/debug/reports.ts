// What the browser tests ask of the picture through the debug hook, beyond the simulation.
import type { ShownPool } from '../scene/pools';
import type { Box, FireStage, Point } from '@mastema/sim';

/** How much of a character is really drawn, and the mark it leaves. */
export interface ShownCharacter {
  readonly id: number;
  /** From 0 (nothing) to 1 (all). */
  readonly share: number;
  readonly mark: 'heard' | 'remembered' | null;
  /** Where the body is drawn, in metres, or `null` when none of it is. */
  readonly at: { readonly x: number; readonly y: number; readonly z: number } | null;
}

/** What `bench=1` measured (`measure.ts`). Times are in milliseconds. */
export interface Bench {
  /** How many frames were timed. */
  readonly frames: number;
  /** The time between one frame and the next: that of half of them, and of all but the slowest 1 %. */
  readonly median: number;
  readonly percentile99: number;
  readonly worst: number;
  /** How many frames the GPU finished in each second. Far under 1000 / median, frames piled up. */
  readonly finishedPerSecond: number;
  /** From sending a frame to the GPU finishing it, for all but the slowest 1 %. */
  readonly lagPercentile99: number;
  /** `false` when the tab was hidden while measuring. */
  readonly valid: boolean;
}

/** A torch that a character carries, in metres. */
export interface CarriedTorch {
  /** `null` once it has left the hand. */
  readonly carriedBy: number | null;
  /** Where its light shines from. */
  readonly light: Point;
  /** Where the hand of the figure has it, or `null` when no hand that is drawn holds it. */
  readonly hand: Point | null;
}

/** One arrow of the run, as the picture has it. Its place is where the simulation has its head. */
export interface ShownArrow {
  readonly state: 'quiver' | 'flight' | 'stuck' | 'lying' | 'broken';
  readonly drawn: boolean;
  readonly position: Point;
}

/** A door as the picture has it. */
export interface ShownDoor {
  readonly shut: boolean;
  /** How far its leaves are drawn back into the walls, from 0 (shut) to 1 (open). */
  readonly share: number;
  /** Its fire, for one that has one: it warms, burns or is charred. */
  readonly fire?: ShownBurnable;
}

/** A web as the picture has it. */
export interface ShownWeb {
  readonly whole: boolean;
  /** How far it is torn, from 0 (whole) to 1 (tatters at its sides). */
  readonly torn: number;
}

/** A thing that burns as the picture has it. */
export interface ShownBurnable {
  readonly stage: FireStage;
  /** How far it has turned black, from 0 (as whole) to 1 (charred). */
  readonly charred: number;
  /** How much it smoulders, from 0 (not at all) to 1 (about to catch). */
  readonly glow: number;
  /** How many tongues of flame the last frame drew of it. */
  readonly flames: number;
}

/** The fire on a character as the picture has it. */
export interface ShownBodyFire {
  /** How many tongues of flame the last frame drew on it: none while it does not burn or show. */
  readonly flames: number;
  /** The place of the light that burns on it, or -1. */
  readonly light: number;
}

/** Each answer is `null` while there is nothing yet to tell. */
export interface PictureReports {
  /** The characters, by id. */
  readonly shown: () => readonly ShownCharacter[] | null;
  /** The bounds of everything that casts a shadow. */
  readonly casting: () => readonly Box[] | null;
  /** The torches that are carried or were, in the order of the lights. */
  readonly torches: () => readonly CarriedTorch[] | null;
  /** The doors of the run, in the order of their doorways. */
  readonly doors: () => readonly ShownDoor[] | null;
  /** The webs of the run, in the order of their doorways. */
  readonly webs: () => readonly ShownWeb[] | null;
  /** Those over things, in their order. */
  readonly websOver: () => readonly ShownWeb[] | null;
  /** The things of the room that burn, in their order. */
  readonly burnables: () => readonly ShownBurnable[] | null;
  /** The flasks of oil and their pools, in the order in which they are thrown. */
  readonly pools: () => readonly ShownPool[] | null;
  /** The fire on each character, by id. */
  readonly bodyFires: () => readonly ShownBodyFire[] | null;
  /** Whether each treasure of the room is drawn, in their order. */
  readonly treasures: () => readonly boolean[] | null;
  /** Whether each find of the room is drawn, in their order. */
  readonly finds: () => readonly boolean[] | null;
  /** Whether the frame blurs the picture, as for a head wound. */
  readonly blurred: () => boolean | null;
  /** All the arrows of the run, in their order. */
  readonly arrows: () => readonly ShownArrow[] | null;
  /** The last finished measurement. */
  readonly bench: () => Bench | null;
}

export const NOTHING_YET: PictureReports = {
  shown: () => null,
  casting: () => null,
  torches: () => null,
  doors: () => null,
  webs: () => null,
  websOver: () => null,
  burnables: () => null,
  pools: () => null,
  bodyFires: () => null,
  treasures: () => null,
  finds: () => null,
  blurred: () => null,
  arrows: () => null,
  bench: () => null,
};
