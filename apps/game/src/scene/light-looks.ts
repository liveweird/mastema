// What is drawn at each light, made of plain shapes. It is drawn only: the simulation does not know
// it, so it casts no shadow, or the floor would look darker than it counts as. No engine here, so
// that tests run it in Node.
import type { LightSource, RoomBox, RoomLight } from '@mastema/contracts';
import { type Box, FLOOR_WIDTH, groundAt, type Point } from '@mastema/sim';

import { SCREEN_UP } from '../render/camera';
import type { EmberSpace } from '../render/specks';
import { ceilingAt, HOLDER, overheadOf, wallBehind } from './wall';

export type Stuff =
  'iron' | 'wood' | 'rag' | 'charred' | 'coal' | 'ash' | 'stone' | 'slate' | 'stalk' | 'cap';

/** One shape, placed from the light, in metres. Shapes are 1 m along each side before `size`. */
export interface LightPiece {
  readonly shape: 'box' | 'cylinder' | 'cone' | 'sphere' | 'cap';
  readonly stuff: Stuff;
  /** What it is while its light is out, when that is something else. */
  readonly out?: Stuff;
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

/** The embers that a fire throws up. */
export interface Embers {
  readonly count: number;
  readonly space: EmberSpace;
}

export interface LightLook {
  /** The turn of the whole about the y axis, in degrees: its front is +z before that. */
  readonly yaw: number;
  readonly pieces: readonly LightPiece[];
  readonly tongues: readonly Tongue[];
  readonly embers: Embers | null;
  /**
   * How far below the light its pieces turn when it lies or flies, in metres, or `null` for a light
   * that never leaves a hand.
   */
  readonly pivot: number | null;
  /**
   * Where a shaft meets the floor, measured from its light, or `null` for any other light. It is of
   * the room that it falls into: its light hangs over that room's ceiling, and so in none.
   */
  readonly lands: Point | null;
  /** Set for what hangs from stone or timber: it goes with what holds it (render/cut.ts). */
  readonly hung?: boolean;
}

const NONE: Point = { x: 0, y: 0, z: 0 };

/** Where the stick and the rag of a torch end, in metres below its flame. */
const STICK_TOP = 0.28;
const RAG_TOP = 0.18;

/** The middle of the rag. */
const RAG = -(STICK_TOP + RAG_TOP) / 2;

const TORCH_FLAME: readonly Tongue[] = [
  { at: { x: 0, y: 0.05, z: 0 }, width: 0.24, height: 0.54, glow: 7 },
  { at: { x: 0.045, y: -0.04, z: 0.03 }, width: 0.16, height: 0.34, glow: 3 },
  { at: { x: -0.05, y: -0.06, z: -0.01 }, width: 0.15, height: 0.3, glow: 3 },
];

const TORCH_EMBERS: Embers = { count: 9, space: { radius: 0.28, from: 0, to: 1.25 } };

/**
 * How far a torch leans that no hand holds, in degrees: it lies flat, or its stick would reach
 * through the floor, or through the tomb that it came down on.
 */
export const LYING = 90;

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

/**
 * Heights that differ by less than this, in metres, are one: in a room that stands higher or lower
 * they add up to other last bits.
 */
const SLACK = 0.001;

/** The height of what a light stands on: `groundAt`, where something must be. */
function standsOn(boxes: readonly RoomBox[], light: Point, width?: number): number {
  const ground = groundAt(boxes, light, width);
  if (ground === undefined) throw new Error('What stands at a light needs a floor under it');
  return ground;
}

/** The nearest wall to a light that hangs on one. */
function wallOf(light: Point, boxes: readonly RoomBox[]): Point {
  const wall = wallBehind(boxes, light);
  if (!wall) throw new Error('What hangs on a wall needs a wall');
  return wall;
}

/** The arm of a wall torch, from the wall behind it. */
function wallArm(flame: Point, boxes: readonly RoomBox[]): LightPiece {
  const wall = wallOf(flame, boxes);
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
    { ...upright('cylinder', 'rag', 0.17, -STICK_TOP, -RAG_TOP), out: 'charred' },
  ];
  // The hand hides nothing of it: the stick runs on as far as the holder would.
  if (mount === 'hand') return stick(HOLDER.bottom);
  /** A stand on what is under the light: from the pole up, its parts hang from the flame. */
  const stand = (height: number): LightPiece[] => [
    upright('box', 'iron', 0.5, -height, 0.08 - height),
    upright('cylinder', 'iron', 0.09, 0.08 - height, -HOLDER.bottom),
  ];
  const holder =
    mount === 'wall' ? [wallArm(position, boxes)] : stand(position.y - standsOn(boxes, position));
  return [
    ...holder,
    upright('cylinder', 'iron', 0.22, -HOLDER.bottom, -HOLDER.top),
    ...stick(HOLDER.top),
  ];
}

/** Coals on the heap in a bowl: where each lies, how large it is and how strongly it glows. */
const COALS = [
  { x: 0.05, z: 0.04, up: 0.11, size: 0.111, glow: 1.6 },
  { x: -0.13, z: 0.1, up: 0.1, size: 0.093, glow: 0.6 },
  { x: 0.18, z: -0.08, up: 0.09, size: 0.085, glow: 0.07 },
  { x: -0.07, z: -0.16, up: 0.1, size: 0.102, glow: 1.1 },
  { x: 0.13, z: 0.18, up: 0.07, size: 0.076, glow: 0.07 },
  { x: -0.24, z: -0.04, up: 0.06, size: 0.085, glow: 0.8 },
  { x: 0.27, z: 0.07, up: 0.04, size: 0.068, glow: 0.6 },
  { x: 0.08, z: -0.26, up: 0.04, size: 0.076, glow: 0.07 },
  { x: -0.15, z: 0.24, up: 0.04, size: 0.068, glow: 0.7 },
  { x: -0.04, z: 0.15, up: 0.1, size: 0.06, glow: 1.3 },
  { x: 0.16, z: 0.04, up: 0.1, size: 0.06, glow: 1 },
  { x: -0.17, z: -0.18, up: 0.06, size: 0.06, glow: 0.07 },
  { x: 0.2, z: -0.2, up: 0.05, size: 0.06, glow: 0.8 },
] as const;

/**
 * The heap of coals, at a height from the light: so many times as wide, each coal so many times as
 * large, and turned by so many radians.
 */
function coals(up: number, spread: number, large: number, turn: number): LightPiece[] {
  return COALS.map((coal): LightPiece => {
    const size = coal.size * large;
    const x = spread * (coal.x * Math.cos(turn) - coal.z * Math.sin(turn));
    const z = spread * (coal.x * Math.sin(turn) + coal.z * Math.cos(turn));
    return {
      shape: 'box',
      stuff: 'coal',
      out: 'ash',
      at: { x, y: up + coal.up, z },
      size: { x: size, y: size * 0.7, z: size * 0.85 },
      turn: { x: x * 160, y: 400 * (x + 2 * z), z: z * 160 },
      glow: coal.glow,
    };
  });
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
      stuff: 'coal',
      out: 'ash',
      at: { x: 0, y: rim + 0.02, z: 0 },
      size: { x: 0.7, y: 0.18, z: 0.7 },
      turn: NONE,
      glow: 0.04,
    },
    ...coals(rim, 1, 1, 0),
  ];
}

const BRAZIER_FLAME: readonly Tongue[] = [
  { at: { x: 0, y: 0.16, z: 0 }, width: 0.42, height: 0.78, glow: 6 },
  { at: { x: 0.18, y: 0.02, z: 0.1 }, width: 0.28, height: 0.5, glow: 3.4 },
  { at: { x: -0.17, y: 0.05, z: 0.09 }, width: 0.3, height: 0.56, glow: 3 },
  { at: { x: 0.02, y: 0, z: -0.19 }, width: 0.28, height: 0.46, glow: 3.4 },
  { at: { x: -0.24, y: -0.08, z: -0.1 }, width: 0.2, height: 0.3, glow: 2.6 },
  { at: { x: 0.26, y: -0.09, z: -0.07 }, width: 0.18, height: 0.28, glow: 2.6 },
];

const BRAZIER_EMBERS: Embers = { count: 16, space: { radius: 0.55, from: 0, to: 1.9 } };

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
      stuff: 'coal',
      out: 'ash',
      at: { x: 0, y: 0.22 - height, z: 0 },
      size: { x: 1.05, y: 0.26, z: 1.05 },
      turn: NONE,
      glow: 0.03,
    },
    // The same coals as in a bowl, more of them and larger.
    ...[0, 1, 2].flatMap((ring) =>
      coals(0.29 - ring * 0.05 - height, 0.6 + ring * 0.5, 1.25, ring * 2.1),
    ),
  ];
}

const PYRE_FLAME: readonly Tongue[] = [
  { at: { x: 0, y: 0.1, z: 0 }, width: 0.72, height: 1.4, glow: 4 },
  { at: { x: 0.32, y: -0.13, z: 0.12 }, width: 0.46, height: 0.94, glow: 2.8 },
  { at: { x: -0.28, y: -0.07, z: -0.16 }, width: 0.5, height: 1.06, glow: 2.8 },
  { at: { x: -0.12, y: -0.22, z: 0.34 }, width: 0.4, height: 0.76, glow: 2.2 },
  { at: { x: 0.12, y: -0.21, z: -0.36 }, width: 0.4, height: 0.78, glow: 2.2 },
  { at: { x: 0.5, y: -0.37, z: -0.18 }, width: 0.3, height: 0.46, glow: 1.8 },
  { at: { x: -0.5, y: -0.36, z: 0.14 }, width: 0.3, height: 0.48, glow: 1.8 },
  { at: { x: 0.24, y: -0.39, z: 0.48 }, width: 0.28, height: 0.42, glow: 1.6 },
];

const PYRE_EMBERS: Embers = { count: 34, space: { radius: 0.95, from: -0.3, to: 2.6 } };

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
      shape: 'cap',
      stuff: 'cap',
      at: { x: cap.x, y: cap.height - height, z: cap.z },
      size: { x: cap.width, y: cap.width * 0.8, z: cap.width },
      // Each leans away from the middle of the cluster.
      turn: { x: cap.z * 55, y: cap.x * 900, z: -cap.x * 55 },
      glow: 0.9,
    },
  ]);
}

/** A box of a rune, seen from its front: x to the right, y up and z out of the stone. */
function plate(at: Point, size: Point, glow: number, roll = 0): LightPiece {
  return { shape: 'box', stuff: 'stone', at, size, turn: { x: 0, y: 0, z: roll }, glow };
}

/** How far the sign stands before the light, and so before the middle of its slab. */
const FRONT = 0.03;

/**
 * The strokes of the sign, from end to end: the alchemists' for earth, a triangle on its point with
 * a bar through it. No letter of a real alphabet of runes, for some of those stand for ugly things
 * today.
 */
const STROKES = [
  { from: [-0.17, 0.155], to: [0.17, 0.15] },
  { from: [-0.152, 0.15], to: [0.002, -0.14] },
  { from: [0.15, 0.154], to: [-0.003, -0.13] },
  { from: [-0.14, -0.004], to: [0.13, 0.004] },
] as const;

/** How well each part of a stroke still glows and how wide it is cut, one stroke after another. */
const WORN = [
  { glow: 0.35, width: 0.018 },
  { glow: 0.75, width: 0.024 },
  { glow: 0.45, width: 0.015 },
  { glow: 0.6, width: 0.022 },
  { glow: 0.15, width: 0.014 },
  { glow: 0.65, width: 0.021 },
  { glow: 0.25, width: 0.016 },
] as const;
const PARTS = 3;

/** One stroke: a dark groove, and in it three parts that glow, each to its own degree. */
function stroke({ from, to }: (typeof STROKES)[number], index: number): LightPiece[] {
  const [x, y] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(x, y);
  const roll = (Math.atan2(y, x) * 180) / Math.PI;
  const at = (share: number, z: number): Point => ({
    x: from[0] + x * share,
    y: from[1] + y * share,
    z,
  });
  const groove = plate(at(0.5, FRONT - 0.01), { x: length + 0.03, y: 0.06, z: 0.02 }, 0, roll);
  return [
    { ...groove, stuff: 'charred' },
    ...Array.from({ length: PARTS }, (_, part) => {
      const { glow, width } = WORN[(index * PARTS + part) % WORN.length] ?? WORN[0];
      const size = { x: length / PARTS - 0.004, y: width, z: 0.02 };
      return plate(at((part + 0.5) / PARTS, FRONT - 0.006), size, glow, roll);
    }),
  ];
}

const SIGN: readonly LightPiece[] = STROKES.flatMap(stroke);

/** How brightly the slab around the sign glows: just enough to be seen beside the sign. */
const SLAB_GLOW = 0.06;

/** A slab with a glowing sign cut into it, set into a standing stone. */
function standingRune(height: number): LightPiece[] {
  const stoneTop = 0.52;
  return [
    plate({ x: 0, y: 0.06 - height, z: -0.16 }, { x: 0.95, y: 0.12, z: 0.6 }, 0),
    plate(
      { x: 0, y: (stoneTop - height) / 2, z: -0.16 },
      { x: 0.66, y: stoneTop + height, z: 0.28 },
      0,
    ),
    plate(NONE, { x: 0.4, y: 0.66, z: 0.05 }, SLAB_GLOW),
    ...SIGN,
  ];
}

/** The same sign, cut into a dark stone of a wall `depth` behind the light. Only its lines glow. */
function wallRune(depth: number): LightPiece[] {
  // The stones of a wall are drawn up to 5 cm behind the front of its box.
  const front = 0.02 - depth;
  // As high as two courses of a wall.
  const stone = plate({ x: 0, y: 0, z: front - 0.05 }, { x: 0.78, y: 0.76, z: 0.1 }, 0);
  return [
    { ...stone, stuff: 'slate' },
    ...SIGN.map((part) => ({ ...part, at: { ...part.at, z: part.at.z + front - 0.016 } })),
  ];
}

/** The same sign, twice as large, cut into the floor `height` below the light. Its top is up the screen. */
function floorRune(height: number): LightPiece[] {
  const large = 2;
  return SIGN.map(({ at, size, turn, ...part }) => ({
    ...part,
    // Laid on its back, what was up points away from the camera, and what was in front is on top.
    at: { x: at.x * large, y: at.z + 0.022 - height, z: -at.y * large },
    size: { x: size.x * large, y: size.z, z: size.y * large },
    turn: { x: 0, y: turn.z, z: 0 },
  }));
}

/** The lowest that the light of a rune can be in a standing stone, in metres. Below, it lies flat. */
const STANDS = 0.3;

/** The turn that brings a front to the camera, which looks at every room from the same side. */
const TO_CAMERA = (Math.atan2(-SCREEN_UP.x, -SCREEN_UP.z) * 180) / Math.PI;

/** A light with nothing at it. */
export const PLAIN: LightLook = {
  yaw: 0,
  pieces: [],
  tongues: [],
  embers: null,
  pivot: null,
  lands: null,
};

/** How far over the floor a spare fire has its flame, as the lowest brazier has, in metres. */
export const SPARE_FLAME = 1.25;
/** How far over a spare flame its embers end, in metres: under the floor of the storey above. */
const SPARE_EMBERS_TO = 1.2;

/**
 * A spare fire of the trial (`debug/trial-fires.ts`): the flames and embers of a brazier and nothing
 * that holds them, for it is lit where nothing stands. Unlike any other look it moves with its light.
 */
export const SPARE_FIRE: LightLook = {
  ...PLAIN,
  tongues: BRAZIER_FLAME,
  embers: {
    count: BRAZIER_EMBERS.count,
    space: { ...BRAZIER_EMBERS.space, to: SPARE_EMBERS_TO },
  },
};

/** How wide the fire on a thing is against that of a brazier, and how far its embers spread. */
const ON_A_THING = { wide: 0.85, embers: { count: 14, radius: 0.45, up: 1.3 } } as const;

/**
 * The flames and embers of a thing that burns, measured from its flame: those of a brazier, standing
 * on its top, `above` metres below, and no wider than it. Its embers end under what lies over it.
 */
export function fireOn(
  above: number,
  flame: Point,
  boxes: readonly RoomBox[],
): { readonly tongues: readonly Tongue[]; readonly embers: Embers } {
  const { wide, embers } = ON_A_THING;
  // How far under its light the feet of the flames of a brazier are.
  const foot = -Math.min(...BRAZIER_FLAME.map(({ at, height }) => at.y - height / 2));
  const tongues = taller(BRAZIER_FLAME, above - foot).map(({ at, width, ...tongue }) => ({
    ...tongue,
    at: { x: at.x * wide, y: at.y, z: at.z * wide },
    width: width * wide,
  }));
  const space = { radius: embers.radius, from: -above, to: embers.up };
  return { tongues, embers: underCeiling({ count: embers.count, space }, flame, boxes) };
}

/**
 * Where the fire of a door stands along it, as shares of its length from its middle, how far its
 * flames stand off the middle of its thickness, clear of its planks, how much wider along it each is
 * spread than on a thing, and how far its embers spread, in metres.
 */
const ON_A_DOOR = { along: [-0.26, 0.26], off: 0.2, spread: 1.4, embers: 0.9 } as const;

/**
 * The flames and embers of a door that burns, in the box of its doorway, measured from its flame:
 * those of a thing (`fireOn`), standing on its floor at two places along each of its faces.
 */
export function fireOnDoor(
  { centre, size }: Box,
  flame: Point,
  floor: number,
  boxes: readonly RoomBox[],
): { readonly tongues: readonly Tongue[]; readonly embers: Embers } {
  const long = size.x < size.z ? 'z' : 'x';
  const across = long === 'x' ? 'z' : 'x';
  const one = fireOn(flame.y - floor, flame, boxes);
  const { along, off, spread, embers } = ON_A_DOOR;
  const tongues = [-1, 1].flatMap((side) =>
    along.flatMap((share) =>
      one.tongues.map(({ at, ...tongue }) => ({
        ...tongue,
        at: {
          x: 0,
          y: at.y,
          z: 0,
          [long]: centre[long] - flame[long] + share * size[long] + at.x * spread,
          [across]: centre[across] - flame[across] + side * (off + Math.abs(at.z) / 4),
        },
      })),
    ),
  );
  const { count, space } = one.embers;
  return { tongues, embers: { count, space: { ...space, radius: embers } } };
}

/**
 * Where a shaft meets the floor, measured from its light. The floor is the lowest stone where it aims
 * at, for it may aim at a thing that stands there, and nothing lies under the room of a shaft.
 */
function landing({ position, towards }: RoomLight, boxes: readonly RoomBox[]): Point {
  if (!towards) throw new Error('A shaft needs a place to fall to');
  const tops = boxes
    .filter(
      ({ centre, size }) =>
        Math.abs(towards.x - centre.x) <= size.x / 2 &&
        Math.abs(towards.z - centre.z) <= size.z / 2,
    )
    .map(({ centre, size }) => centre.y + size.y / 2);
  if (tops.length === 0) throw new Error('A shaft needs a floor under it');
  return {
    x: towards.x - position.x,
    y: Math.min(...tops) - position.y,
    z: towards.z - position.z,
  };
}

function rune({ mount, position }: RoomLight, boxes: readonly RoomBox[]): LightLook {
  if (mount === 'wall') {
    const wall = wallOf(position, boxes);
    const [x, z] = [position.x - wall.x, position.z - wall.z];
    return {
      ...PLAIN,
      yaw: (Math.atan2(x, z) * 180) / Math.PI,
      pieces: wallRune(Math.hypot(x, z)),
    };
  }
  const height = position.y - standsOn(boxes, position);
  const pieces = height < STANDS - SLACK ? floorRune(height) : standingRune(height);
  return { ...PLAIN, yaw: TO_CAMERA, pieces };
}

/**
 * The shapes that `standing` gives for what is under the light, so far below it, without those that
 * would hang over its edge.
 */
function onItsGround(
  standing: (height: number) => LightPiece[],
  { position: { x, y, z } }: RoomLight,
  boxes: readonly RoomBox[],
): LightPiece[] {
  const ground = standsOn(boxes, { x, y, z });
  return standing(y - ground).filter(({ at }) => {
    const under = groundAt(boxes, { x: x + at.x, y, z: z + at.z });
    return under !== undefined && Math.abs(under - ground) < SLACK;
  });
}

/** A fire that nothing holds in the hand or on a wall. */
interface Fire {
  /** All of it, as it stands on the floor with its light this high. */
  readonly pieces: (height: number) => LightPiece[];
  readonly tongues: readonly Tongue[];
  readonly embers: Embers;
  /** The middle of the bed of coals, in metres above the floor. */
  readonly bed: number;
  /** How far under its light that is when it burns low. A light may be higher, never lower. */
  readonly under: number;
  /**
   * In a piece of the room: how far the middle of the bed is under the top of what holds it,
   * and how wide the fire is against one on the floor.
   */
  readonly held: { readonly sunk: number; readonly wide: number };
}

const FIRES: Readonly<Record<string, Fire>> = {
  brazier: {
    pieces: brazier,
    tongues: BRAZIER_FLAME,
    embers: BRAZIER_EMBERS,
    bed: 1.03,
    under: 0.22,
    held: { sunk: 0.02, wide: 0.6 },
  },
  pyre: {
    pieces: pyre,
    tongues: PYRE_FLAME,
    embers: PYRE_EMBERS,
    bed: 0.22,
    under: 0.78,
    held: { sunk: 0.09, wide: 0.75 },
  },
};

/**
 * The flames of a light that is `more` metres higher than when they burn low, so that what they burn
 * in shades less of the floor. They still stand on the same coals, and are taller by as much.
 */
function taller(tongues: readonly Tongue[], more: number): Tongue[] {
  const tallest = Math.max(...tongues.map(({ height }) => height));
  return tongues.map(({ at, height, ...tongue }) => {
    const grown = (more * height) / tallest;
    return { ...tongue, at: { ...at, y: at.y - more + grown / 2 }, height: height + grown };
  });
}

/**
 * The embers of a light that stays where it is, which end under what lies over it: they are drawn
 * over what is behind them, and would seem to come out of the floor above.
 */
function underCeiling(
  { count, space }: Embers,
  position: Point,
  boxes: readonly RoomBox[],
): Embers {
  const to = Math.min(space.to, ceilingAt(boxes, position, space.radius) - position.y);
  return { count, space: { ...space, to } };
}

/**
 * A fire. Where a piece of the room holds it, that piece draws the bowl or the logs with their dead
 * coals, and only those that glow are left to draw here. All of it then stays within that piece.
 */
function fire(id: string, position: Point, boxes: readonly RoomBox[]): LightLook {
  const kind = Object.hasOwn(FIRES, id) ? FIRES[id] : undefined;
  if (!kind) throw new Error(`There is no look for a '${id}' that nothing holds`);
  const floor = standsOn(boxes, position, FLOOR_WIDTH);
  const height = position.y - floor;
  // How high what holds it reaches over that floor.
  const top = standsOn(boxes, position) - floor;
  const held = top > SLACK;
  const lowest = (held ? top - kind.held.sunk : kind.bed) + kind.under;
  const more = height - lowest;
  // The flames would be shorter than nothing, or start under the coals.
  if (more < -SLACK) {
    throw new Error(`Light the ${id} at ${lowest.toFixed(2)} m over its floor or higher`);
  }
  const wide = held ? kind.held.wide : 1;
  const within = ({ x, y, z }: Point): Point => ({ x: x * wide, y, z: z * wide });
  const { count, space } = kind.embers;
  return {
    ...PLAIN,
    pieces: kind
      .pieces(kind.bed + kind.under)
      .filter(({ glow, shape }) => !held || (glow > 0 && shape === 'box'))
      .map((piece) => ({
        ...piece,
        at: within({ ...piece.at, y: piece.at.y - more }),
        size: within(piece.size),
      })),
    tongues: taller(kind.tongues, more).map((tongue) => ({
      ...tongue,
      at: within(tongue.at),
      width: tongue.width * wide,
    })),
    embers: underCeiling(
      { count, space: { ...space, radius: space.radius * wide, from: space.from - more } },
      position,
      boxes,
    ),
  };
}

/** The model browser's lights, at which nothing is drawn, whatever their sources say. */
const BARE: ReadonlySet<string> = new Set(['lamp', 'daylight']);

/** The wick of a lantern, which burns behind its bars. */
const LANTERN_FLAME: readonly Tongue[] = [
  { at: { x: 0, y: 0.02, z: 0 }, width: 0.15, height: 0.25, glow: 7 },
];

/** A lantern throws no embers. */
const LANTERN_EMBERS: Embers = { count: 0, space: { radius: 0.1, from: 0, to: 0.2 } };

/** An iron lantern round the flame, on a chain from the beam or the stone straight over it. */
function lantern(position: Point, boxes: readonly RoomBox[]): LightLook {
  const top = 0.27;
  const over = overheadOf(boxes, position) - position.y;
  if (!Number.isFinite(over) || over < top) {
    throw new Error('A lantern needs something to hang from');
  }
  const bars = [-1, 1].flatMap((x) =>
    [-1, 1].map((z): LightPiece => ({
      ...upright('box', 'iron', 0.022, -0.15, 0.15),
      at: { x: x * 0.11, y: 0, z: z * 0.11 },
    })),
  );
  const cap: LightPiece = {
    shape: 'cone',
    stuff: 'iron',
    at: { x: 0, y: 0.2, z: 0 },
    size: { x: 0.36, y: 0.12, z: 0.36 },
    turn: NONE,
    glow: 0,
  };
  return {
    ...PLAIN,
    pieces: [
      upright('box', 'iron', 0.26, -0.19, -0.15),
      // The oil in its well, which its own wick lights.
      { ...upright('cylinder', 'coal', 0.12, -0.15, -0.09), glow: 1.2 },
      ...bars,
      cap,
      upright('box', 'iron', 0.03, 0.25, over),
    ],
    tongues: LANTERN_FLAME,
    hung: true,
    embers: LANTERN_EMBERS,
  };
}

/** What is drawn at a light of a room. What stands, stands on what is under it, however high. */
export function lookOf(
  light: RoomLight,
  source: LightSource,
  boxes: readonly RoomBox[],
): LightLook {
  if (BARE.has(source.id)) return PLAIN;
  switch (source.drawnAs) {
    case 'shaft':
      return { ...PLAIN, lands: landing(light, boxes) };
    case 'fungus':
      return { ...PLAIN, pieces: onItsGround(fungus, light, boxes) };
    case 'rune':
      return rune(light, boxes);
    case 'flame':
      break;
  }
  // Content says only that they burn, so which fire it is goes by the source.
  if (source.id === 'lantern') return lantern(light.position, boxes);
  if (light.mount !== 'none') {
    return {
      ...PLAIN,
      pieces: torch(light, boxes),
      tongues: TORCH_FLAME,
      embers:
        light.mount === 'hand' ? TORCH_EMBERS : underCeiling(TORCH_EMBERS, light.position, boxes),
      pivot: light.mount === 'hand' ? RAG : null,
    };
  }
  return fire(source.id, light.position, boxes);
}
