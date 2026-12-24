// What is drawn at each light, made of plain shapes. It is drawn only: the simulation does not know
// it, so it casts no shadow, or the floor would look darker than it counts as. No engine here, so
// that tests run it in Node.
import type { LightSource, RoomBox, RoomLight } from '@mastema/contracts';
import type { Point } from '@mastema/sim';

import { SCREEN_UP } from '../render/camera';
import { HOLDER, wallBehind } from './wall';

export type Stuff = 'iron' | 'wood' | 'rag' | 'charred' | 'stone' | 'stalk';

/** One shape, placed from the light, in metres. Shapes are 1 m along each side before `size`. */
export interface LightPiece {
  readonly shape: 'box' | 'cylinder' | 'cone' | 'sphere';
  readonly stuff: Stuff;
  readonly at: Point;
  readonly size: Point;
  /** Euler angles in degrees: about x, then y, then z. */
  readonly turn: Point;
  /** How strongly it glows in the colour of its light, and with it; 0 for what does not glow. */
  readonly glow: number;
}

/** One tongue of a flame. */
export interface Tongue {
  /** Its middle at its plain height, from the light. */
  readonly at: Point;
  readonly width: number;
  readonly height: number;
  /** How strongly it glows: the strongest looks yellow, the weaker ones orange. */
  readonly glow: number;
}

export interface LightLook {
  /** The turn of the whole about the y axis, in degrees: its front is +z before that. */
  readonly yaw: number;
  readonly pieces: readonly LightPiece[];
  readonly tongues: readonly Tongue[];
}

const NONE: Point = { x: 0, y: 0, z: 0 };

/** Where the stick and the rag of a torch end, in metres below its flame. */
const STICK_TOP = 0.28;
const RAG_TOP = 0.18;

const TORCH_FLAME: readonly Tongue[] = [{ at: NONE, width: 0.2, height: 0.42, glow: 8 }];

/** An upright box or cylinder under the light, between two heights measured from it. */
function upright(
  shape: 'box' | 'cylinder',
  stuff: Stuff,
  width: number,
  bottom: number,
  top: number,
): LightPiece {
  return {
    shape,
    stuff,
    at: { x: 0, y: (bottom + top) / 2, z: 0 },
    size: { x: width, y: top - bottom, z: width },
    turn: NONE,
    glow: 0,
  };
}

/** The arm of a wall torch, from the wall behind it. */
function wallArm(flame: Point, boxes: readonly RoomBox[]): LightPiece {
  const wall = wallBehind(boxes, flame);
  if (!wall) throw new Error('A wall torch needs a wall to hang on');
  const dx = flame.x - wall.x;
  const dz = flame.z - wall.z;
  return {
    shape: 'box',
    stuff: 'iron',
    at: { x: -dx / 2, y: -HOLDER.bottom, z: -dz / 2 },
    size: { x: 0.08, y: 0.08, z: Math.hypot(dx, dz) },
    turn: { x: 0, y: (Math.atan2(dx, dz) * 180) / Math.PI, z: 0 },
    glow: 0,
  };
}

/** A torch, and what holds it: a stand on the floor, an arm from the wall, or a hand. */
function torch({ mount, position }: RoomLight, boxes: readonly RoomBox[]): LightPiece[] {
  const stick = (bottom: number): LightPiece[] => [
    upright('cylinder', 'wood', 0.1, -bottom, -STICK_TOP),
    upright('cylinder', 'rag', 0.17, -STICK_TOP, -RAG_TOP),
  ];
  // The hand hides nothing of it: the stick runs on as far as the holder would.
  if (mount === 'hand') return stick(HOLDER.bottom);
  const holder =
    mount === 'wall'
      ? [wallArm(position, boxes)]
      : [
          // From the pole up, the parts hang from the flame.
          upright('box', 'iron', 0.5, -position.y, 0.08 - position.y),
          upright('cylinder', 'iron', 0.09, 0.08 - position.y, -HOLDER.bottom),
        ];
  return [
    ...holder,
    upright('cylinder', 'iron', 0.22, -HOLDER.bottom, -HOLDER.top),
    ...stick(HOLDER.top),
  ];
}

/** An iron bowl of coals on three legs, which stand on the floor `height` below the light. */
function brazier(height: number): LightPiece[] {
  const rim = -0.24;
  const floor = -height;
  // Each leg leans in towards the bowl.
  const lean = 11;
  const top = rim - 0.05;
  const legs = [30, 150, 270].map((yaw): LightPiece => {
    const radians = (yaw * Math.PI) / 180;
    return {
      shape: 'cylinder',
      stuff: 'iron',
      at: { x: -0.4 * Math.sin(radians), y: (floor + top) / 2, z: -0.4 * Math.cos(radians) },
      size: { x: 0.07, y: (top - floor) / Math.cos((lean * Math.PI) / 180), z: 0.07 },
      turn: { x: lean, y: yaw, z: 0 },
      glow: 0,
    };
  });
  return [
    ...legs,
    // A cone on its tip.
    {
      shape: 'cone',
      stuff: 'iron',
      at: { x: 0, y: rim - 0.22, z: 0 },
      size: { x: 0.8, y: 0.44, z: 0.8 },
      turn: { x: 180, y: 0, z: 0 },
      glow: 0,
    },
    upright('cylinder', 'iron', 0.86, rim - 0.03, rim + 0.03),
    {
      shape: 'sphere',
      stuff: 'charred',
      at: { x: 0, y: rim + 0.02, z: 0 },
      size: { x: 0.7, y: 0.2, z: 0.7 },
      turn: NONE,
      glow: 1.2,
    },
  ];
}

const BRAZIER_FLAME: readonly Tongue[] = [
  { at: { x: 0, y: 0.08, z: 0 }, width: 0.42, height: 0.66, glow: 8 },
  { at: { x: 0.18, y: -0.03, z: 0.1 }, width: 0.26, height: 0.42, glow: 3 },
  { at: { x: -0.17, y: -0.01, z: 0.09 }, width: 0.28, height: 0.46, glow: 2.4 },
  { at: { x: 0.02, y: -0.04, z: -0.19 }, width: 0.26, height: 0.4, glow: 3 },
];

/** Charred logs piled crosswise on the floor `height` below the light, with embers between them. */
function pyre(height: number): LightPiece[] {
  const log = (up: number, across: number, yaw: number, length: number): LightPiece => {
    const radians = (yaw * Math.PI) / 180;
    return {
      shape: 'cylinder',
      stuff: 'charred',
      at: { x: across * Math.cos(radians), y: up - height, z: -across * Math.sin(radians) },
      size: { x: 0.2, y: length, z: 0.2 },
      turn: { x: 90, y: yaw, z: 0 },
      glow: 0,
    };
  };
  return [
    log(0.1, -0.42, 90, 1.6),
    log(0.1, 0, 90, 1.7),
    log(0.1, 0.42, 90, 1.5),
    log(0.27, -0.4, 4, 1.5),
    log(0.27, 0.05, -5, 1.6),
    log(0.27, 0.43, 2, 1.4),
    log(0.44, -0.26, 84, 1.3),
    log(0.44, 0.24, 97, 1.2),
    {
      shape: 'sphere',
      stuff: 'charred',
      at: { x: 0, y: 0.36 - height, z: 0 },
      size: { x: 1.05, y: 0.42, z: 1.05 },
      turn: NONE,
      glow: 1.2,
    },
  ];
}

const PYRE_FLAME: readonly Tongue[] = [
  { at: { x: 0, y: 0.1, z: 0 }, width: 0.7, height: 1.25, glow: 8 },
  { at: { x: 0.32, y: -0.15, z: 0.12 }, width: 0.42, height: 0.8, glow: 2.4 },
  { at: { x: -0.28, y: -0.08, z: -0.16 }, width: 0.46, height: 0.92, glow: 3 },
  { at: { x: -0.12, y: -0.24, z: 0.34 }, width: 0.36, height: 0.62, glow: 2 },
  { at: { x: 0.12, y: -0.22, z: -0.36 }, width: 0.36, height: 0.64, glow: 2 },
];

/** Each cap of a cluster: where it stands from the light, how high its cap is, and how wide. */
const CAPS = [
  { x: 0, z: 0, height: 0.23, width: 0.27 },
  { x: 0.22, z: 0.07, height: 0.15, width: 0.2 },
  { x: -0.18, z: 0.14, height: 0.18, width: 0.21 },
  { x: 0.07, z: -0.22, height: 0.13, width: 0.18 },
  { x: -0.15, z: -0.17, height: 0.1, width: 0.15 },
  { x: 0.33, z: -0.12, height: 0.08, width: 0.13 },
  { x: 0.09, z: 0.29, height: 0.1, width: 0.16 },
  { x: -0.36, z: -0.03, height: 0.07, width: 0.12 },
] as const;

/** A cluster of glowing caps, each on a stalk from the floor. */
function fungus(height: number): LightPiece[] {
  return CAPS.flatMap((cap): LightPiece[] => [
    {
      shape: 'cylinder',
      stuff: 'stalk',
      at: { x: cap.x, y: cap.height / 2 - height, z: cap.z },
      size: { x: cap.width * 0.25, y: cap.height, z: cap.width * 0.25 },
      turn: NONE,
      glow: 0,
    },
    {
      shape: 'sphere',
      stuff: 'stalk',
      at: { x: cap.x, y: cap.height - height, z: cap.z },
      size: { x: cap.width, y: cap.width * 0.5, z: cap.width },
      turn: NONE,
      glow: 0.8,
    },
  ]);
}

/** A glowing slab, with a brighter sign on it, set into a standing stone. */
function rune(height: number): LightPiece[] {
  const front = 0.03;
  const block = (stuff: Stuff, at: Point, size: Point, glow: number, roll = 0): LightPiece => ({
    shape: 'box',
    stuff,
    at,
    size,
    turn: { x: 0, y: 0, z: roll },
    glow,
  });
  const stoneTop = 0.52;
  return [
    block('stone', { x: 0, y: 0.06 - height, z: -0.16 }, { x: 0.95, y: 0.12, z: 0.6 }, 0),
    block(
      'stone',
      { x: 0, y: (stoneTop - height) / 2, z: -0.16 },
      { x: 0.66, y: stoneTop + height, z: 0.28 },
      0,
    ),
    block('stone', NONE, { x: 0.4, y: 0.66, z: 0.05 }, 0.35),
    // The sign: the alchemists' for earth, a triangle on its point with a bar through it. No letter
    // of a real alphabet of runes, for some of those stand for ugly things today.
    block('stone', { x: 0, y: 0.15, z: front }, { x: 0.34, y: 0.05, z: 0.03 }, 6),
    block('stone', { x: -0.075, y: 0.01, z: front }, { x: 0.05, y: 0.33, z: 0.03 }, 6, 28),
    block('stone', { x: 0.075, y: 0.01, z: front }, { x: 0.05, y: 0.33, z: 0.03 }, 6, -28),
    block('stone', { x: 0, y: 0, z: front }, { x: 0.28, y: 0.04, z: 0.03 }, 6),
  ];
}

/** The turn that brings a front to the camera, which looks at every room from the same side. */
const TO_CAMERA = (Math.atan2(-SCREEN_UP.x, -SCREEN_UP.z) * 180) / Math.PI;

/** What is drawn at a light of a room. The floor is at height 0. */
export function lookOf(
  light: RoomLight,
  source: LightSource,
  boxes: readonly RoomBox[],
): LightLook {
  const height = light.position.y;
  switch (source.drawnAs) {
    case 'shaft':
      return { yaw: 0, pieces: [], tongues: [] };
    case 'fungus':
      return { yaw: 0, pieces: fungus(height), tongues: [] };
    case 'rune':
      return { yaw: TO_CAMERA, pieces: rune(height), tongues: [] };
    case 'flame':
      break;
  }
  // Content says only that they burn, so which fire it is goes by the source.
  if (light.mount !== 'none') {
    return { yaw: 0, pieces: torch(light, boxes), tongues: TORCH_FLAME };
  }
  switch (source.id) {
    case 'brazier':
      return { yaw: 0, pieces: brazier(height), tongues: BRAZIER_FLAME };
    case 'pyre':
      return { yaw: 0, pieces: pyre(height), tongues: PYRE_FLAME };
    default:
      throw new Error(`There is no look for a '${source.id}' that nothing holds`);
  }
}
