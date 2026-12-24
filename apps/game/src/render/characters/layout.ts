// What a character drawn with shapes is made of, and where each part sits. No engine here, so that
// tests run it in Node.
import type { Character } from '@mastema/contracts';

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
const SHIELD: Colour = [0.75, 0.16, 0.08];

/**
 * How much each part glows in one that glows. The weapon, the face and the shield give off more
 * than the body, so that they can still be told apart in the dark.
 */
const GLOW: Record<Part['name'], number> = {
  body: 0.07,
  face: 0.16,
  crest: 0.16,
  weapon: 0.2,
  shield: 0.14,
};

/** How the weapon is held: its tip up and out, so that the body hides it from fewer sides. */
const WEAPON = { pitch: -30, yaw: -25 };
/** The shield faces ahead and a little outwards. It is thick, to show even when seen edge on. */
const SHIELD_TURN = { pitch: 0, yaw: 20 };
const LEVEL = { pitch: 0, yaw: 0 };

/** A body with a face, a crest that points ahead, a weapon on the right and a shield on the left. */
export function partsOf(
  { side, radius, height, eyeHeight }: Character,
  glows: boolean,
): readonly Part[] {
  const part = (
    name: Part['name'],
    size: Part['size'],
    at: Part['at'],
    colour: Colour,
    turn: Part['turn'] = LEVEL,
    shape: Part['shape'] = 'box',
  ): Part => ({ name, shape, size, at, turn, colour, glow: glows ? GLOW[name] : 0 });
  const { body, face } = SIDES[side];
  // The blade runs from the hand along the way it is held, so its middle is half way along.
  const blade = height * 0.65;
  const hand = { x: -(radius + 0.12), y: height * 0.45, z: radius * 0.4 };
  const pitch = (WEAPON.pitch * Math.PI) / 180;
  const yaw = (WEAPON.yaw * Math.PI) / 180;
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
      { x: radius * 0.26, y: radius * 0.26, z: blade },
      {
        x: hand.x + (blade / 2) * Math.cos(pitch) * Math.sin(yaw),
        y: hand.y - (blade / 2) * Math.sin(pitch),
        z: hand.z + (blade / 2) * Math.cos(pitch) * Math.cos(yaw),
      },
      STEEL,
      WEAPON,
    ),
    // Out past the side of the body and ahead of it, so that it shows from behind too.
    part(
      'shield',
      { x: radius * 1.4, y: height * 0.36, z: radius * 0.35 },
      { x: radius * 1.15 + 0.08, y: height * 0.52, z: radius },
      SHIELD,
      SHIELD_TURN,
    ),
  ];
}

/** The turn about the y axis, in degrees, that brings +z to the facing. */
export function yawDegrees(facingX: number, facingZ: number): number {
  return (Math.atan2(facingX, facingZ) * 180) / Math.PI;
}
