// The measures of the spider in metres, stated once: the mesh is built to them
// (tools/assets/spider/) and the pose goes by them. y is up, +z ahead and +x to its left, from the
// point on the floor under it. No engine and no imports, so that Node reads it as it is.

export interface Vec {
  x: number;
  y: number;
  z: number;
}

/** The pivot of the front part of the body, which bears the legs. */
export const BODY: Readonly<Vec> = { x: 0, y: 0.36, z: 0.08 };
/** The waist, from `BODY`: the abdomen turns about it. */
export const WAIST: Readonly<Vec> = { x: 0, y: 0.02, z: -0.15 };
/** The root of the left fang, from `BODY`. The right one is its mirror. */
export const FANG: Readonly<Vec> = { x: 0.058, y: -0.03, z: 0.185 };
/** The root of the left palp, from `BODY`. The right one is its mirror. */
export const PALP: Readonly<Vec> = { x: 0.11, y: -0.045, z: 0.15 };

interface Pair {
  /** The hip of the left leg, from `BODY`. */
  readonly hip: Readonly<Vec>;
  /** Where its foot rests on the floor, from the point under the spider. */
  readonly rest: { readonly x: number; readonly z: number };
  /** Thigh, shin and foot. */
  readonly lengths: readonly [number, number, number];
}

/** The four pairs of legs, from the front. */
export const PAIRS: readonly Pair[] = [
  { hip: { x: 0.12, y: -0.045, z: 0.12 }, rest: { x: 0.5, z: 0.74 }, lengths: [0.43, 0.44, 0.27] },
  { hip: { x: 0.155, y: -0.045, z: 0.04 }, rest: { x: 0.8, z: 0.34 }, lengths: [0.43, 0.44, 0.27] },
  {
    hip: { x: 0.155, y: -0.045, z: -0.05 },
    rest: { x: 0.78, z: -0.2 },
    lengths: [0.41, 0.42, 0.26],
  },
  {
    hip: { x: 0.125, y: -0.045, z: -0.13 },
    rest: { x: 0.56, z: -0.66 },
    lengths: [0.45, 0.46, 0.29],
  },
];

export interface Leg {
  /** 0 for the front pair to 3 for the last. */
  readonly pair: number;
  /** 1 for a left leg, -1 for a right one. */
  readonly side: 1 | -1;
  /** Which of the two groups of four it steps with. */
  readonly group: 0 | 1;
  readonly hip: Readonly<Vec>;
  readonly rest: { readonly x: number; readonly z: number };
  readonly lengths: readonly [number, number, number];
}

/**
 * The eight legs: the left ones from the front, then the right ones. A group is the first and third
 * of one side with the second and fourth of the other.
 */
export const LEGS: readonly Leg[] = ([1, -1] as const).flatMap((side) =>
  PAIRS.map(({ hip, rest, lengths }, pair): Leg => ({
    pair,
    side,
    group: (pair + (side === 1 ? 0 : 1)) % 2 === 0 ? 0 : 1,
    hip: { x: side * hip.x, y: hip.y, z: hip.z },
    rest: { x: side * rest.x, z: rest.z },
    lengths,
  })),
);

/** The names of the bones in the file, in the order of the skin's joints. */
export const BONES = {
  body: 'body',
  abdomen: 'abdomen',
  fangs: ['fang-l', 'fang-r'],
  palps: ['palp-l', 'palp-r'],
  legs: LEGS.map((_, leg) => [0, 1, 2].map((part) => `leg-${String(leg)}-${String(part)}`)),
} as const;
