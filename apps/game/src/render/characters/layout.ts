// What a character drawn with shapes is made of, and where each part sits. No engine here, so that
// tests run it in Node.
import type { Character } from '@mastema/contracts';

import { bladeLength, bladeMiddle, createStance, stanceOf } from './stance';

type Colour = readonly [number, number, number];

/**
 * One shape, placed as if its character stood at the origin and faced +z. Its right is then −x.
 */
export interface Part {
  readonly name: 'body' | 'face' | 'crest' | 'weapon' | 'shield';
  /** The engine's capsule is 1 m across and 2 m tall, its box 1 m along each side. */
  readonly shape: 'capsule' | 'box';
  /** The scale along each axis. */
  readonly size: { readonly x: number; readonly y: number; readonly z: number };
  readonly at: { readonly x: number; readonly y: number; readonly z: number };
  /** In degrees: `pitch` below 0 lifts the front end, then `yaw` turns it towards +x. */
  readonly turn: { readonly pitch: number; readonly yaw: number };
  readonly colour: Colour;
  /** How much of its colour it gives off by itself. It lights nothing else. */
  readonly glow: number;
}

/** The colours of each side. Under torchlight a blue turns dull and only a strong green stays one. */
const SIDES: Record<Character['side'], { readonly body: Colour; readonly face: Colour }> = {
  adventurers: { body: [0.46, 0.55, 0.8], face: [0.95, 0.72, 0.45] },
  greenskins: { body: [0.2, 0.75, 0.12], face: [0.85, 0.95, 0.2] },
};
const STEEL: Colour = [0.8, 0.84, 0.9];

/**
 * The blade of each side, its width in radii. A goblin's is broad and pale, for the player reads its
 * windup to parry.
 */
const BLADES: Record<Character['side'], { readonly colour: Colour; readonly width: number }> = {
  adventurers: { colour: STEEL, width: 0.26 },
  greenskins: { colour: [0.98, 0.95, 0.82], width: 0.58 },
};
const SHIELD: Colour = [0.75, 0.16, 0.08];

/**
 * How much each part of the player's own figure glows. The weapon, the face and the shield give off
 * more than the body, so that they can still be told apart in the dark.
 */
const GLOW: Record<Part['name'], number> = {
  body: 0.07,
  face: 0.16,
  crest: 0.16,
  weapon: 0.2,
  shield: 0.14,
};

const LEVEL = { pitch: 0, yaw: 0 };

const STANDING = {
  kind: 'free',
  skill: null,
  elapsed: 0,
  left: 0,
  windup: 0,
  active: 0,
  recovery: 0,
  every: 0,
  fallen: 0,
  part: 1,
  own: false,
  sneaking: false,
  parrying: false,
  invulnerable: false,
  poisoned: false,
  alight: false,
  alongX: 0,
  alongZ: 0,
  tick: 0,
  jarred: null,
  torch: false,
  atDoor: false,
  drinking: false,
  wields: null,
  spent: 0,
} as const;

/**
 * A body with a face, a crest that points ahead, a weapon on the right and a shield on the left.
 * `glow` is what every part gives off alike, or 'own' for the player's figure.
 */
export function partsOf(character: Character, glow: number | 'own'): readonly Part[] {
  const { side, radius, height, eyeHeight } = character;
  const part = (
    name: Part['name'],
    size: Part['size'],
    at: Part['at'],
    colour: Colour,
    turn: Part['turn'] = LEVEL,
    shape: Part['shape'] = 'box',
  ): Part => ({ name, shape, size, at, turn, colour, glow: glow === 'own' ? GLOW[name] : glow });
  const { body, face } = SIDES[side];
  const blade = BLADES[side];
  // Weapon and shield are built as they are held when standing free. A stance moves them.
  const rest = stanceOf(character, STANDING, createStance());
  return [
    part(
      'body',
      { x: 2 * radius, y: height / 2, z: 2 * radius },
      { x: 0, y: height / 2, z: 0 },
      body,
      LEVEL,
      'capsule',
    ),
    // A visor that stands out of the front of the head.
    part(
      'face',
      { x: radius * 1.2, y: height * 0.07, z: radius * 0.5 },
      { x: 0, y: eyeHeight, z: radius * 0.9 },
      face,
    ),
    // Along the top of the head: the camera looks down, so it shows from every side.
    part(
      'crest',
      { x: radius * 0.25, y: height * 0.06, z: radius * 1.7 },
      { x: 0, y: height, z: radius * 0.3 },
      face,
    ),
    part(
      'weapon',
      { x: radius * blade.width, y: radius * 0.26, z: bladeLength(character) },
      bladeMiddle(character, rest, { x: 0, y: 0, z: 0 }),
      blade.colour,
      { pitch: rest.pitch, yaw: rest.yaw },
    ),
    // Out past the side of the body and ahead of it, so that it shows from behind too. It is
    // thick, to show even when seen edge on.
    part(
      'shield',
      { x: radius * 1.4, y: height * 0.36, z: radius * 0.35 },
      { x: rest.shieldX, y: rest.shieldY, z: rest.shieldZ },
      SHIELD,
      { pitch: rest.shieldPitch, yaw: rest.shieldYaw },
    ),
  ];
}

/** The two eyes of a goblin, to either side of the middle of its face; others have none that show. */
export function eyesOf({ side, radius, eyeHeight }: Character) {
  if (side !== 'greenskins') return null;
  return {
    at: { x: radius * 0.34, y: eyeHeight, z: radius * 1.16 },
    size: radius * 0.24,
    colour: [1, 0.72, 0.12] as Colour,
  };
}

/** The turn about the y axis, in degrees, that brings +z to the facing. */
export function yawDegrees(facingX: number, facingZ: number): number {
  return (Math.atan2(facingX, facingZ) * 180) / Math.PI;
}
