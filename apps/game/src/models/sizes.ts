// How large a piece is, by which the model browser sets its camera and its lights: by its boxes, or
// for one that has none, or whose boxes say little of how large it looks, by the box about its model.
// tests/model-sizes.test.ts holds all of it to the models. No engine, so that tests run it in Node.
import type { RoomPiece } from '@mastema/contracts';
import type { Point } from '@mastema/sim';

import { entry, PIECES } from '../content';
import { boxesOfPiece } from '../world/pieces';

export interface Bounds {
  readonly min: Point;
  readonly max: Point;
}

/** The least and the most of a model along x, y and z, from the middle of its foot, in metres. */
type Corners = readonly [min: readonly number[], max: readonly number[]];

const PHIAL: Corners = [
  [-0.08, 0, -0.08],
  [0.08, 0.42, 0.08],
];

export const DRAWN: Readonly<Record<string, Corners>> = {
  axe: [
    [-0.31, 0, -0.18],
    [0.72, 0.29, 0.35],
  ],
  bones: [
    [-0.59, -0.02, -0.46],
    [0.62, 0.23, 0.42],
  ],
  'cinders-a': [
    [-0.49, -0.01, -0.5],
    [0.45, 0.03, 0.51],
  ],
  'cinders-b': [
    [-0.9, -0.01, -1.45],
    [0.87, 0.07, 1.41],
  ],
  'cobweb-corner': [
    [-0.47, 1.32, -0.47],
    [0.43, 2.6, 0.45],
  ],
  'cobweb-piers': [
    [-0.34, 2.16, -2.32],
    [0.58, 2.34, 2.31],
  ],
  'cobweb-span': [
    [-0.46, 2.16, -1.06],
    [0.44, 2.6, 1.06],
  ],
  flask: [
    [-0.15, 0, -0.15],
    [0.15, 0.39, 0.15],
  ],
  'floor-edge': [
    [-1, -0.39, -0.1],
    [1, 0.03, 0.03],
  ],
  'floor-slab-a': [
    [-1, -0.01, -1],
    [1, 0.04, 1],
  ],
  'floor-slab-b': [
    [-1, -0.04, -1],
    [1, 0.08, 1],
  ],
  'floor-slab-c': [
    [-1, -0.02, -1],
    [1, 0.06, 1],
  ],
  'kaykit-candles': [
    [-0.17, 0, -0.16],
    [0.33, 0.87, 0.23],
  ],
  'kaykit-floor': [
    [-2, -0.1, -2],
    [2, 0.05, 2],
  ],
  'kaykit-torch': [
    [-0.28, -0.38, 0],
    [0.28, 0.68, 0.62],
  ],
  'ledger-a': [
    [-0.5, -0.09, -1.05],
    [0.5, 0.05, 1.05],
  ],
  'ledger-b': [
    [-0.5, -0.1, -1.05],
    [0.5, 0.07, 1.05],
  ],
  'ledger-c': [
    [-0.5, -0.09, -1.05],
    [0.5, 0.03, 1.05],
  ],
  'mine-floor-a': [
    [-2, -0.05, -2],
    [2, 0.06, 2],
  ],
  'mine-floor-b': [
    [-2, -0.05, -2],
    [2, 0.07, 2],
  ],
  'mine-floor-c': [
    [-2, -0.05, -2],
    [2, 0.06, 2],
  ],
  'rock-scree-a': [
    [-1.04, -0.05, -0.06],
    [0.94, 0.15, 0.59],
  ],
  'rock-scree-b': [
    [-1.06, -0.06, -0.17],
    [1.09, 0.2, 0.51],
  ],
  'mine-rail': [
    [-0.56, -0.02, -1],
    [0.56, 0.1, 1],
  ],
  'mine-rail-end': [
    [-0.57, -0.02, -1],
    [0.75, 0.18, 0.8],
  ],
  'mine-boards': [
    [-0.75, 0, -0.51],
    [0.75, 0.09, 0.47],
  ],
  'mine-tools': [
    [-0.53, 0.01, -0.08],
    [0.34, 1.04, 0.3],
  ],
  'oil-flask': [
    [-0.17, 0, -0.17],
    [0.21, 0.33, 0.17],
  ],
  'charred-heap': [
    [-0.37, 0, -0.37],
    [0.31, 0.12, 0.35],
  ],
  'phial-owls-eyes': PHIAL,
  'phial-stoneskin': PHIAL,
  'phial-swiftness': PHIAL,
  reliquary: [
    [-0.38, 0, -0.26],
    [0.38, 0.86, 0.26],
  ],
  skulls: [
    [-0.39, -0.01, -0.15],
    [0.37, 0.49, 0.1],
  ],
  'stair-down': [
    [-0.82, -2.87, -3.83],
    [0.82, 0, 0.49],
  ],
  steps: [
    [-0.8, 0, -0.76],
    [0.8, 1.25, 0.75],
  ],
  'web-brazier': [
    [-0.81, 0, -0.93],
    [1.04, 1.12, 1.07],
  ],
  'web-chest': [
    [-0.59, 0, -0.62],
    [0.84, 0.88, 0.91],
  ],
  'web-half': [
    [-0.53, -0.01, -0.1],
    [0.56, 3, 0.1],
  ],
  'web-wall': [
    [-0.51, -0.01, 0],
    [0.51, 1.21, 0.03],
  ],
  // Its stair goes up behind the grate, and is drawn stone without a box.
  'well-grate': [
    [-0.88, -0.05, -1.96],
    [0.88, 2.62, 0.66],
  ],
};

/** The box about all of these. */
export function boundsOf(all: readonly Bounds[]): Bounds {
  const of = (end: keyof Bounds, take: (...values: number[]) => number): Point => ({
    x: take(...all.map((bounds) => bounds[end].x)),
    y: take(...all.map((bounds) => bounds[end].y)),
    z: take(...all.map((bounds) => bounds[end].z)),
  });
  return { min: of('min', Math.min), max: of('max', Math.max) };
}

/** The box about a piece where it stands. */
export function pieceBounds(standing: RoomPiece): Bounds {
  const piece = entry(PIECES, standing.piece);
  const corners = DRAWN[standing.piece];
  let boxes = piece.boxes;
  if (corners) {
    const [[x0 = 0, y0 = 0, z0 = 0], [x1 = 0, y1 = 0, z1 = 0]] = corners;
    boxes = [
      {
        centre: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
        size: { x: x1 - x0, y: y1 - y0, z: z1 - z0 },
        filled: false,
      },
    ];
  }
  // Turned and moved as a piece's boxes are.
  const placed = boxesOfPiece(standing, { [standing.piece]: { ...piece, boxes } });
  return boundsOf(
    placed.map(({ centre, size }) => ({
      min: { x: centre.x - size.x / 2, y: centre.y - size.y / 2, z: centre.z - size.z / 2 },
      max: { x: centre.x + size.x / 2, y: centre.y + size.y / 2, z: centre.z + size.z / 2 },
    })),
  );
}
