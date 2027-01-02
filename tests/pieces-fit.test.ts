// The boxes of a piece are content, its model is built by `make assets`. The boxes block bodies, sight
// and light, and cast the shadows, so the model has to stay where they are.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import type { NodeIO } from '@gltf-transform/core';
import type { Specular } from '@gltf-transform/extensions';
import type { Material, Piece, PieceBox } from '@mastema/contracts';
import { validateBytes } from 'gltf-validator';
import { beforeAll, describe, expect, it } from 'vitest';

import { CHARACTERS, entry, MATERIALS, PIECES, TEMPLATES } from '../apps/game/src/content';
import { createPlacing } from '../apps/game/src/render/cut';
import { DRAWN_STONE } from '../apps/game/src/scene/drawn-stone';
import { CORE_DEPTH } from '../apps/game/src/scene/shadow-proxies';
import { STEP } from '../packages/sim/src/world-query.ts';
import { createIO, pieceGlb } from '../tools/assets/gltf.mjs';
import { buildPiece, PIECES as BUILT } from '../tools/assets/pieces/index.mjs';

const root = join(import.meta.dirname, '..');
const assets = join(root, 'assets');

/** How far a model may stick out of its boxes, and its boxes past the model, in metres. */
const LEEWAY = 0.05;
/** Room for the rounding of quantised positions. */
const ROUNDING = 0.002;
const TRIANGLES = 5000;

/** The pieces that nothing bumps into: they have no boxes. */
const DRAWN_ONLY = [
  'axe',
  'bones',
  'charred-heap',
  'cinders-a',
  'cinders-b',
  'cobweb-corner',
  'cobweb-piers',
  'cobweb-span',
  'flask',
  'floor-edge',
  'floor-slab-a',
  'floor-slab-b',
  'floor-slab-c',
  'kaykit-candles',
  'kaykit-floor',
  'kaykit-torch',
  'ledger-a',
  'ledger-b',
  'ledger-c',
  'mine-boards',
  'mine-floor-a',
  'mine-floor-b',
  'mine-floor-c',
  'mine-rail',
  'mine-rail-end',
  'mine-tools',
  'oil-flask',
  'phial-owls-eyes',
  'phial-stoneskin',
  'phial-swiftness',
  'reliquary',
  'rock-scree-a',
  'rock-scree-b',
  'skulls',
  'stair-down',
  'steps',
  'web-brazier',
  'web-chest',
  'web-half',
  'web-wall',
];

type Vector = readonly [number, number, number];
interface Box {
  readonly min: Vector;
  readonly max: Vector;
}
const cornersOf = ({ centre, size }: PieceBox): Box => ({
  min: [centre.x - size.x / 2, centre.y - size.y / 2, centre.z - size.z / 2],
  max: [centre.x + size.x / 2, centre.y + size.y / 2, centre.z + size.z / 2],
});

const AXES = [0, 1, 2] as const;

function distance(point: Vector, { min, max }: Box): number {
  const out = AXES.map((i) => Math.max(min[i] - point[i], 0, point[i] - max[i]));
  return Math.sqrt(out.reduce((sum, value) => sum + value * value, 0));
}

/** Whether a triangle that is seen from `side` along z lies over the place `x`, `y`. */
function triangleCovers(
  positions: readonly Vector[],
  indices: readonly number[],
  x: number,
  y: number,
  side: number,
): boolean {
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => positions[indices[i + k] ?? 0] ?? [0, 0, 0]) as [
      Vector,
      Vector,
      Vector,
    ];
    // Twice the area as seen from +z: positive for one that faces +z.
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (area * side <= 0 || a[2] * side < 0) continue;
    const u = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area;
    const v = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area;
    if (u >= -1e-9 && v >= -1e-9 && u + v <= 1 + 1e-9) return true;
  }
  return false;
}

function bounds(points: readonly Vector[]): Box {
  const along = (i: 0 | 1 | 2) => points.map((point) => point[i]);
  const least = (i: 0 | 1 | 2) => along(i).reduce((a, b) => Math.min(a, b), Infinity);
  const most = (i: 0 | 1 | 2) => along(i).reduce((a, b) => Math.max(a, b), -Infinity);
  return { min: [least(0), least(1), least(2)], max: [most(0), most(1), most(2)] };
}

/** Whether a point of a model may stand out of the boxes of its piece: no body gets there. */
type Unreachable = (point: Vector) => boolean;

/** How a model and its boxes disagree. */
function misfits(
  points: readonly Vector[],
  boxes: readonly Box[],
  unreachable: Unreachable = () => false,
): string[] {
  if (boxes.length === 0) return [];
  const problems: string[] = [];
  const worst = points.reduce(
    (most, point) =>
      unreachable(point)
        ? most
        : Math.max(most, Math.min(...boxes.map((box) => distance(point, box)))),
    0,
  );
  if (worst > LEEWAY + ROUNDING) {
    problems.push(`the model sticks ${worst.toFixed(3)} m out of its boxes`);
  }
  const model = bounds(points);
  const solid = bounds(boxes.flatMap(({ min, max }) => [min, max]));
  for (const i of AXES) {
    const past = Math.max(model.min[i] - solid.min[i], solid.max[i] - model.max[i]);
    if (past > LEEWAY + ROUNDING) {
      problems.push(`the boxes reach ${past.toFixed(3)} m past the model along ${'xyz'.charAt(i)}`);
    }
  }
  return problems;
}

type Triangle = readonly [Vector, Vector, Vector];

/** What is left of a flat shape on one side of a plane across axis `i`. */
function cut(shape: readonly Vector[], i: 0 | 1 | 2, side: 1 | -1, limit: number): Vector[] {
  return shape.flatMap((a, at) => {
    const b = shape[(at + 1) % shape.length] ?? a;
    const [from, to] = [side * (a[i] - limit), side * (b[i] - limit)];
    const kept = from >= 0 ? [a] : [];
    if (from >= 0 === to >= 0) return kept;
    const share = from / (from - to);
    const across = (k: 0 | 1 | 2) => a[k] + (b[k] - a[k]) * share;
    return [...kept, [across(0), across(1), across(2)] as const];
  });
}

/** What of a triangle lies in a box: the box's six sides cut it down to that. */
function inside(triangle: Triangle, { min, max }: Box): readonly Vector[] {
  let shape: readonly Vector[] = triangle;
  for (const i of AXES) shape = cut(cut(shape, i, 1, min[i]), i, -1, max[i]);
  return shape;
}
const reaches = (triangle: Triangle, box: Box): boolean => inside(triangle, box).length > 0;

const minus = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Whether a ray meets a triangle, further than a tenth of a millimetre away. */
function meets(from: Vector, way: Vector, [a, b, c]: Triangle): boolean {
  const [ab, ac, start] = [minus(b, a), minus(c, a), minus(from, a)];
  const across = cross(way, ac);
  const scale = dot(ab, across);
  if (Math.abs(scale) < 1e-12) return false;
  const u = dot(start, across) / scale;
  const along = cross(start, ab);
  const v = dot(way, along) / scale;
  return u >= 0 && v >= 0 && u + v <= 1 && dot(ac, along) / scale > 1e-4;
}

/** Ways to look, spread evenly over a sphere. */
const WAYS = Array.from({ length: 200 }, (_, i): Vector => {
  const y = 1 - (2 * i + 1) / 200;
  const round = Math.sqrt(1 - y * y);
  const angle = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.cos(angle) * round, y, Math.sin(angle) * round];
});

/** How many triangles have a part in the core of a box that can be seen from outside the model. */
function seenInCore(triangles: readonly Triangle[], { min, max }: Box): number {
  const core: Box = {
    min: [min[0] + CORE_DEPTH, min[1] + CORE_DEPTH, min[2] + CORE_DEPTH],
    max: [max[0] - CORE_DEPTH, max[1] - CORE_DEPTH, max[2] - CORE_DEPTH],
  };
  return triangles.filter((triangle) => {
    const shape = inside(triangle, core);
    if (shape.length === 0) return false;
    const mean = (i: 0 | 1 | 2) => shape.reduce((sum, point) => sum + point[i], 0) / shape.length;
    const middle: Vector = [mean(0), mean(1), mean(2)];
    const [a, b, c] = triangle;
    const outwards = cross(minus(b, a), minus(c, a));
    return WAYS.some(
      (way) =>
        dot(way, outwards) > 0 &&
        !triangles.some((other) => other !== triangle && meets(middle, way, other)),
    );
  }).length;
}

/** The sides of a box within 5 cm of which nothing of the model lies. */
function bareSides(triangles: readonly Triangle[], { min, max }: Box): string[] {
  const out = LEEWAY + ROUNDING;
  return AXES.flatMap((i) =>
    (['-', '+'] as const)
      .filter((sign) => {
        const face = sign === '-' ? min[i] : max[i];
        const corner = (end: Vector, way: number, k: 0 | 1 | 2) =>
          (k === i ? face : end[k]) + way * out;
        const near: Box = {
          min: [corner(min, -1, 0), corner(min, -1, 1), corner(min, -1, 2)],
          max: [corner(max, 1, 0), corner(max, 1, 1), corner(max, 1, 2)],
        };
        return !triangles.some((triangle) => reaches(triangle, near));
      })
      .map((sign) => `${sign}${'xyz'.charAt(i)}`),
  );
}

/** How deep two boxes reach into each other: 0 where they touch, less where they are apart. */
function depth(a: PieceBox, b: PieceBox): number {
  return Math.min(
    ...(['x', 'y', 'z'] as const).map(
      (axis) => (a.size[axis] + b.size[axis]) / 2 - Math.abs(a.centre[axis] - b.centre[axis]),
    ),
  );
}

/** The pairs of boxes that meet by less than 5 cm, or stand less than 5 cm apart. */
function loose(boxes: readonly PieceBox[]): string[] {
  return boxes.flatMap((a, i) =>
    boxes.slice(i + 1).flatMap((b, j) => {
      const value = depth(a, b);
      const fine = value >= 0.05 - 1e-9 || value <= -0.05 + 1e-9;
      return fine ? [] : [`boxes ${String(i)} and ${String(i + j + 1)}: ${value.toFixed(4)} m`];
    }),
  );
}

const pieces = Object.values(PIECES);
const byId = (id: string): Piece => entry(PIECES, id);

/**
 * Where the stone of the way out may stand, which only the model of `well-grate` draws: on the walls
 * of the well's head, between them as far as just before the grate, flat on the floor, and over the
 * head of the tallest.
 */
function atTheWayOut(): Unreachable {
  const { pieces: placed } = entry(TEMPLATES, 'crypt-exit');
  const at = (id: string) => placed.find(({ piece }) => piece === id)?.position ?? expect.fail(id);
  const [grate, head] = [at('well-grate'), at('stair-head')];
  const walls = byId('stair-head').boxes.map(({ centre, size }) =>
    cornersOf({
      centre: {
        x: centre.x + head.x - grate.x,
        y: centre.y + head.y - grate.y,
        z: centre.z + head.z - grate.z,
      },
      size,
      filled: false,
    }),
  );
  const between = Math.min(...walls.flatMap(({ min, max }) => [min[0], max[0]].map(Math.abs)));
  const irons = Math.max(...byId('well-grate').boxes.map((box) => cornersOf(box).max[2]));
  const tallest = Math.max(...Object.values(CHARACTERS).map(({ height }) => height));
  return (point) => {
    const [x, y, z] = point;
    return (
      y <= LEEWAY ||
      y >= tallest ||
      (Math.abs(x) <= between && z <= irons + LEEWAY) ||
      walls.some((box) => distance(point, box) <= LEEWAY + ROUNDING)
    );
  };
}

let io: NodeIO;
beforeAll(async () => {
  io = await createIO();
});

/** Every triangle of a model, where the file puts it. */
async function trianglesOf(model: string): Promise<Triangle[]> {
  const document = await io.read(join(assets, model));
  return document
    .getRoot()
    .listNodes()
    .flatMap((node) => {
      const m = node.getWorldMatrix();
      return (node.getMesh()?.listPrimitives() ?? []).flatMap((primitive) => {
        const positions = primitive.getAttribute('POSITION');
        const indices = primitive.getIndices();
        if (!positions || !indices) throw new Error(`${model} has a part without triangles`);
        const at = (corner: number): Vector => {
          const [x = 0, y = 0, z = 0] = positions.getElement(indices.getScalar(corner), []);
          return [
            m[0] * x + m[4] * y + m[8] * z + m[12],
            m[1] * x + m[5] * y + m[9] * z + m[13],
            m[2] * x + m[6] * y + m[10] * z + m[14],
          ];
        };
        return Array.from({ length: indices.getCount() / 3 }, (_, i): Triangle => [
          at(3 * i),
          at(3 * i + 1),
          at(3 * i + 2),
        ]);
      });
    });
}

describe('every piece', () => {
  it('has a model of its own name, and every model of a piece is one', () => {
    const models = ['pieces', 'props'].flatMap((folder) =>
      readdirSync(join(assets, folder))
        .filter((name) => name !== '.DS_Store')
        .map((name) => `${folder}/${name}`),
    );
    expect(pieces.map(({ model }) => model).sort()).toEqual(models.sort());
    for (const { id, model } of pieces) expect(basename(model)).toBe(`${id}.glb`);
  });

  it('has boxes unless it is only drawn', () => {
    const without = pieces.filter(({ boxes }) => boxes.length === 0).map(({ id }) => id);
    expect(without.sort()).toEqual(DRAWN_ONLY);
  });

  it('has no box thinner than a room allows', () => {
    for (const { id, boxes } of pieces) {
      for (const { size } of boxes) {
        expect(Math.min(size.x, size.y, size.z), id).toBeGreaterThanOrEqual(0.05);
      }
    }
  });

  it.each(pieces.map((piece) => [piece.id, piece] as const))(
    '%s stays within 5 cm of its boxes, or stands where no body gets',
    async (id, { model, boxes }) => {
      const points = (await trianglesOf(model)).flat();
      const unreachable = id === 'well-grate' ? atTheWayOut() : undefined;
      expect(misfits(points, boxes.map(cornersOf), unreachable)).toEqual([]);
    },
  );

  it.each(pieces.map((piece) => [piece.id, piece] as const))(
    '%s has something drawn near every side of every box',
    async (_, { model, boxes }) => {
      const triangles = await trianglesOf(model);
      const bare = boxes.flatMap((box, i) =>
        bareSides(triangles, cornersOf(box)).map((side) => `box ${String(i)}, side ${side}`),
      );
      expect(bare).toEqual([]);
    },
  );

  // A part that is drawn as an instance takes its normals from the transform itself (`scene/instances.ts`):
  // a scale that differs by the axis would bend them.
  it.each(pieces.map((piece) => [piece.id, piece] as const))(
    '%s is scaled alike along every axis',
    async (_, { model }) => {
      const document = await io.read(join(assets, model));
      for (const node of document.getRoot().listNodes()) {
        const [x, y, z] = node.getWorldScale();
        expect(y).toBeCloseTo(x, 6);
        expect(z).toBeCloseTo(x, 6);
        expect(x).toBeGreaterThan(0);
      }
    },
  );

  // The core of a filled box casts by its near side, and would blacken what is drawn inside it.
  it.each(
    pieces.flatMap((piece) =>
      piece.boxes.flatMap((box, i) => (box.filled ? [[piece.id, i, piece, box] as const] : [])),
    ),
  )('%s fills its box %i: nothing to be seen lies in the core', async (_, __, { model }, box) => {
    expect(Math.min(box.size.x, box.size.y, box.size.z)).toBeGreaterThan(2 * CORE_DEPTH + 0.05);
    expect(seenInCore(await trianglesOf(model), cornersOf(box))).toBe(0);
  });

  // As the boxes of a room must: in between, sight would slip along the plane two boxes share.
  it.each(pieces.map((piece) => [piece.id, piece] as const))(
    '%s has boxes that overlap by 5 cm or more where they meet, and stand clear otherwise',
    (_, { boxes }) => {
      expect(loose(boxes)).toEqual([]);
    },
  );
});

describe('the way out', () => {
  it('has no stone where a body goes beside it or before it', () => {
    const unreachable = atTheWayOut();
    for (const point of [
      [1, 1, 0],
      [0, 1, 0.3],
      [0.8, 1.5, 0.2],
      [-1, 0.2, 0.4],
    ] as const) {
      expect(unreachable(point), point.join()).toBe(false);
    }
  });

  // As every piece of a dungeon: the floor of the next storey is at 3 m.
  it('ends at 2.65 m or lower', async () => {
    const { max } = bounds((await trianglesOf(byId('well-grate').model)).flat());
    expect(max[1]).toBeLessThanOrEqual(2.65);
  });
});

describe('the stone that a thing is drawn on', () => {
  /** How high a model reaches over a small square about a place, from its floor. */
  function highest(triangles: readonly Triangle[], x: number, z: number): number {
    const column: Box = { min: [x - 0.01, 0, z - 0.01], max: [x + 0.01, 3, z + 0.01] };
    const points = triangles.flatMap((triangle) => inside(triangle, column));
    return points.reduce((most, [, y]) => Math.max(most, y), 0);
  }

  /** Places over the stone, clear of the cross of the reliquary and of the arch of the way out. */
  const PLACES: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
    reliquary: [
      [0.2, 0],
      [-0.2, 0],
    ],
    'well-grate': Array.from({ length: 9 }, (_, step) =>
      [-0.5, 0, 0.5].map((x) => [x, -0.24 - step * 0.2] as const),
    ).flat(),
    'charred-heap': [
      [0, 0],
      [0.1, 0],
      [-0.1, 0.05],
      [0.05, 0.12],
    ],
  };

  it('is where the model has it', async () => {
    expect(Object.keys(PLACES)).toEqual(Object.keys(DRAWN_STONE));
    for (const [id, places] of Object.entries(PLACES)) {
      const triangles = await trianglesOf(byId(id).model);
      for (const [x, z] of places) {
        const drawn = DRAWN_STONE[id]?.(x, z) ?? 0;
        const off = Math.abs(highest(triangles, x, z) - drawn);
        expect(off, `${id} at ${String(x)}, ${String(z)}`).toBeLessThan(LEEWAY);
      }
    }
  });
});

describe('the edge of a floor', () => {
  // Or it would be cut with the floor below its own, and hang in the air when that one stays.
  it('belongs to the floor that it ends, where it lies lowest too', async () => {
    const { min, max } = bounds((await trianglesOf(byId('floor-edge').model)).flat());
    /** The most that a template lets one down, so that no two drawn faces lie in one plane. */
    const lower = 0.0045;
    const between = (i: 0 | 1 | 2): number => (min[i] + max[i]) / 2;
    const edge = {
      centre: { x: between(0), y: between(1) - lower, z: between(2) },
      size: { x: max[0] - min[0], y: max[1] - min[1], z: max[2] - min[2] },
    };
    // It faces +z, and the floor ends at z = 0.
    const floor = { centre: { x: 0, y: -0.2, z: -2 }, size: { x: 4, y: 0.4, z: 4 } };

    expect(createPlacing([], [floor])([edge]).floor).toBeCloseTo(0, 9);
  });
});

describe('the rule of the fit', () => {
  const unit: Box = { min: [0, 0, 0], max: [1, 1, 1] };
  const corners: Vector[] = [unit.min, unit.max];

  it('accepts a model 5 cm out and boxes 5 cm past it', () => {
    expect(misfits([...corners, [1.05, 0.5, 0.5]], [unit])).toEqual([]);
    expect(misfits(corners, [{ min: [-0.05, 0, 0], max: [1.05, 1, 1] }])).toEqual([]);
  });

  it('names a model that sticks out', () => {
    expect(misfits([...corners, [1.2, 0.5, 0.5]], [unit])).toEqual([
      'the model sticks 0.200 m out of its boxes',
    ]);
  });

  it('names boxes wider than what is drawn', () => {
    expect(misfits(corners, [{ min: [0, 0, 0], max: [1, 1.3, 1] }])).toEqual([
      'the boxes reach 0.300 m past the model along y',
    ]);
  });
});

describe('the rule of the sides', () => {
  // A slab 1 m wide and deep that lies on the floor of a box.
  const slab: Triangle[] = [
    [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
    ],
    [
      [0, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
  ];

  it('finds what crosses a side far from any corner of the model', () => {
    const inside: Box = { min: [0.4, -0.04, 0.4], max: [0.6, 0.04, 0.6] };
    expect(bareSides(slab, inside)).toEqual([]);
  });

  it('names the sides of a box near which nothing is drawn', () => {
    expect(bareSides(slab, { min: [0, -0.04, 0], max: [1.4, 0.5, 1] })).toEqual(['+x', '+y']);
  });
});

describe('the rule of the core', () => {
  it('names what a heap shows inside its box', async () => {
    const { model, boxes } = byId('kaykit-rubble');
    const triangles = await trianglesOf(model);
    const seen = boxes.map((box) => seenInCore(triangles, cornersOf(box)));
    expect(Math.max(...seen)).toBeGreaterThan(20);
  });

  it('leaves alone what other stones hide', async () => {
    const { model, boxes } = byId('pier-a');
    const triangles = await trianglesOf(model);
    const shaft = boxes[1];
    if (!shaft) throw new Error('The pier has lost its shaft');

    const buried = triangles.filter((triangle) => seenInCore([triangle], cornersOf(shaft)) > 0);

    expect(buried.length).toBeGreaterThan(20);
    expect(seenInCore(triangles, cornersOf(shaft))).toBe(0);
  });
});

describe('rubble', () => {
  const top = (id: string) => Math.max(...byId(id).boxes.map((box) => cornersOf(box).max[1]));
  const footprint = (id: string) =>
    Math.min(...(['x', 'z'] as const).map((axis) => byId(id).boxes[0]?.size[axis] ?? 0));

  it('is a low heap that is walked over and a high one that stops a body', () => {
    expect(top('rubble-a')).toBeLessThanOrEqual(STEP);
    expect(top('rubble-b')).toBeGreaterThan(STEP + 0.3);
  });

  it('is large enough to read as a fall of stone, and keeps within its module', () => {
    for (const id of ['rubble-a', 'rubble-b']) {
      expect(footprint(id), id).toBeGreaterThan(1.4);
      for (const { size } of byId(id).boxes) expect(Math.max(size.x, size.z), id).toBeLessThan(2);
    }
  });
});

describe('openings', () => {
  const inside = (id: string, point: Vector) =>
    byId(id).boxes.some((box) => distance(point, cornersOf(box)) === 0);

  it('the recess of the niche is left open by its boxes', () => {
    for (const point of [
      [0, 1.5, 0.45],
      [0.4, 0.85, 0.3],
      [-0.4, 1.9, 0],
      [0, 2.4, 0.2],
    ] as const) {
      expect(inside('niche', point), point.join()).toBe(false);
    }
  });

  it('light passes between the bars of the gate and not through them', () => {
    expect(inside('gate', [0, 1, 0.36])).toBe(false);
    expect(inside('gate', [0.2, 1.4, 0.36])).toBe(false);
    expect(inside('gate', [0.1, 1, 0.36])).toBe(true);
  });

  it('light passes between the bars of the well grate and not through them', () => {
    // Beside the lock plate, and between the rails over and under it.
    for (const x of [-0.66, -0.48, -0.24, 0.24, 0.48]) {
      expect(inside('well-grate', [x, 0.8, 0]), String(x)).toBe(false);
      expect(inside('well-grate', [x, 1.6, 0]), String(x)).toBe(false);
    }
    expect(inside('well-grate', [0, 0.8, 0])).toBe(false);
    for (const x of [-0.6, -0.36, -0.12, 0.12, 0.36, 0.6]) {
      expect(inside('well-grate', [x, 0.8, 0]), String(x)).toBe(true);
    }
  });

  it('light passes between the bars of the KayKit gate and not through them', () => {
    for (const x of [-1, -0.5, 0, 0.5, 1]) {
      for (const y of [1.3, 1.85, 2.35]) {
        expect(inside('kaykit-gate', [x, y, 0]), [x, y].join()).toBe(false);
      }
    }
    for (const x of [-1.25, -0.75, -0.25, 0.25, 0.75, 1.25]) {
      expect(inside('kaykit-gate', [x, 1.3, 0]), String(x)).toBe(true);
    }
  });

  it('nothing solid stands beside the shield on the KayKit pillar', () => {
    for (const x of [-1, -0.8, 0.8, 1]) {
      expect(inside('kaykit-pillar', [x, 1.6, 0.7]), String(x)).toBe(false);
    }
    expect(inside('kaykit-pillar', [0, 2, 0.8])).toBe(true);
  });
});

describe('our own pieces', () => {
  it.each(BUILT.map((piece) => [piece.id, piece] as const))(
    '%s is what its script builds, under 5,000 triangles',
    async (id, piece) => {
      const mesh = buildPiece(piece);
      expect(mesh.triangles).toBeLessThan(TRIANGLES);
      // The same bytes: a build is repeatable, and nobody changed a script without building.
      const committed = readFileSync(join(assets, 'pieces', `${id}.glb`));
      expect((await pieceGlb(io, id, mesh)).equals(committed)).toBe(true);
    },
  );

  it.each(BUILT.map(({ id }) => id))('%s has tangents and UVs', async (id) => {
    const document = await io.read(join(assets, 'pieces', `${id}.glb`));
    for (const mesh of document.getRoot().listMeshes()) {
      for (const primitive of mesh.listPrimitives()) {
        expect(primitive.listSemantics().sort()).toEqual([
          'NORMAL',
          'POSITION',
          'TANGENT',
          'TEXCOORD_0',
        ]);
      }
    }
  });
});

// Threads cost little: a dungeon hangs a dozen of them.
describe('the cobwebs', () => {
  const webs = BUILT.filter(({ id }) => id.startsWith('cobweb-'));

  it.each(webs.map((piece) => [piece.id, piece] as const))(
    '%s has 400 triangles and 40 kB at the most',
    (id, piece) => {
      expect(buildPiece(piece).triangles).toBeLessThanOrEqual(400);
      expect(readFileSync(join(assets, 'pieces', `${id}.glb`)).length).toBeLessThanOrEqual(40_000);
    },
  );

  it('are built, and no piece takes the id `web`', () => {
    expect(webs.map(({ id }) => id)).toEqual(['cobweb-corner', 'cobweb-span', 'cobweb-piers']);
    expect(BUILT.map(({ id }) => id)).not.toContain('web');
  });

  // Nobody walks through one that hangs overhead: the tallest body is 2.1 m. It runs along z from
  // one stone to the other, 1.5 cm and a little more into each, and is no wider than a pier.
  it.each([
    // From a pier to a wall, 2.05 m.
    ['cobweb-span', 1.07],
    // From a pier to a pier: 4 m between their shafts, and half a metre over the stump of one to
    // what is left standing of it.
    ['cobweb-piers', 2.32],
  ] as const)('hangs %s overhead, as wide as a pier and no wider', (id, half) => {
    const piece = BUILT.find((one) => one.id === id);
    if (!piece) throw new Error(`No ${id} is built`);
    const all = [...buildPiece(piece).parts.values()].flatMap(({ positions }) => positions);
    const { min, max } = bounds(all);

    expect(min[1]).toBeGreaterThanOrEqual(2.15);
    expect(max[1]).toBeLessThanOrEqual(2.65);
    expect(max[0] - min[0]).toBeGreaterThan(0.75);
    expect(max[0] - min[0]).toBeLessThanOrEqual(1);
    expect(min[2]).toBeGreaterThanOrEqual(-half);
    expect(max[2]).toBeLessThanOrEqual(half);
    // It is no mirror image, and its two ends lie as far from its middle.
    expect(min[2]).toBeCloseTo(-max[2], 2);
  });

  // The flames burn below a web overhead, so no normal of it looks up. One between two piers looks
  // down. One that ends on a wall is seen against that wall, and has to be paler: its threads look
  // away from it as its face does, towards +z at turn 0, and a little down.
  it.each([
    ['cobweb-span', [0, -0.29, 0.96]],
    ['cobweb-piers', [0, -1, 0]],
  ] as const)('lights %s from where its flames are', (id, towards) => {
    const piece = BUILT.find((one) => one.id === id);
    if (!piece) throw new Error(`No ${id} is built`);
    const normals = [...buildPiece(piece).parts.values()].flatMap((part) => part.normals);

    for (const normal of normals) {
      for (const axis of AXES) expect(normal[axis]).toBeCloseTo(towards[axis], 2);
    }
  });
});

describe('the webs over things', () => {
  it.each([
    // The tents, from the floor to the cross of the chest and to the rim of the bowl.
    ['web-chest', { min: [-1.05, -0.02, -1.05], max: [1.05, 0.9, 1.05] }],
    ['web-brazier', { min: [-1.1, -0.02, -1.1], max: [1.1, 1.14, 1.1] }],
    // The web before a wall torch, flat, from its foot up.
    ['web-wall', { min: [-0.52, -0.02, -0.03], max: [0.52, 1.22, 0.06] }],
  ] as const)('%s keeps to what it is hung by, with few triangles', (id, within) => {
    const piece = BUILT.find((one) => one.id === id);
    if (!piece) throw new Error(`No ${id} is built`);
    const mesh = buildPiece(piece);
    const { min, max } = bounds([...mesh.parts.values()].flatMap(({ positions }) => positions));

    for (const axis of AXES) {
      expect(min[axis]).toBeGreaterThanOrEqual(within.min[axis]);
      expect(max[axis]).toBeLessThanOrEqual(within.max[axis]);
    }
    expect(mesh.triangles).toBeLessThanOrEqual(TRIANGLES);
    expect(readFileSync(join(assets, 'pieces', `${id}.glb`)).length).toBeLessThanOrEqual(80_000);
  });
});

describe('half of a web across a doorway', () => {
  /** A doorway is 2.1 m wide and its wall 3 m high over the floor. Its box is 0.3 m thick. */
  const [HALF, TOP, THICK] = [1.05, 3, 0.3];
  /** How far a half may reach past the middle, over the other, so that no seam shows. */
  const OVER = 0.05;
  const half = BUILT.find(({ id }) => id === 'web-half');
  if (!half) throw new Error('No half of a web is built');
  const mesh = buildPiece(half);
  const parts = [...mesh.parts.values()];
  const points = parts.flatMap(({ positions }) => positions);

  it('reaches from its jamb to the middle, from the floor to the head of the wall', () => {
    const { min, max } = bounds(points);

    // A thread that ends at the jamb is as wide again, within the wall.
    expect(min[0]).toBeGreaterThan(-HALF / 2 - 0.015);
    expect(min[0]).toBeLessThanOrEqual(-HALF / 2 + ROUNDING);
    expect(max[0]).toBeGreaterThanOrEqual(HALF / 2);
    expect(max[0]).toBeLessThanOrEqual(HALF / 2 + OVER);
    // A thread along the floor is half under it.
    expect(min[1]).toBeGreaterThan(-0.02);
    expect(min[1]).toBeLessThan(0.01);
    expect(max[1]).toBeGreaterThan(TOP - 0.02);
    expect(max[1]).toBeLessThanOrEqual(TOP);
  });

  // The shadow of a web is cast by a core 1 cm to either side of its middle (scene/doors.ts): what
  // is nearer to the middle than that is in the dark.
  it('lies within the thickness of its wall, and clear of the core of its shadow', () => {
    for (const [, , z] of points) {
      expect(Math.abs(z)).toBeLessThan(THICK / 2);
      expect(Math.abs(z)).toBeGreaterThan(0.015);
    }
  });

  // It stops light and sight in the rules, so the picture must not let one see through it.
  it('lets nothing be seen through it, on either face', () => {
    for (const side of [1, -1]) {
      for (let x = -HALF / 2 + 0.06; x < HALF / 2; x += 0.047) {
        for (let y = 0.03; y < TOP - 0.15; y += 0.053) {
          const covered = parts.some(({ positions, indices }) =>
            triangleCovers(positions, indices, x, y, side),
          );
          expect(covered, `${String(side)} ${x.toFixed(3)} ${y.toFixed(3)}`).toBe(true);
        }
      }
    }
  });

  it('has 5,000 triangles and 80 kB at the most', () => {
    expect(mesh.triangles).toBeLessThanOrEqual(TRIANGLES);
    expect(readFileSync(join(assets, 'pieces', 'web-half.glb')).length).toBeLessThanOrEqual(80_000);
  });
});

describe('the materials', () => {
  /** The files under assets/ that a material is made of. */
  const filesOf = (material: Material): string[] => {
    if (material.kind === 'plain') return [];
    if (material.kind === 'atlas') return [material.atlas];
    return ['colour', 'normal', 'arm'].map((map) => `${material.textures}/${map}.webp`);
  };

  it.each(pieces.map(({ id, model }) => [id, model] as const))(
    'of %s are all in content',
    async (_, model) => {
      const document = await io.read(join(assets, model));
      const names = document
        .getRoot()
        .listMaterials()
        .map((material) => material.getName());
      expect(names.length).toBeGreaterThan(0);
      expect(names.filter((name) => !Object.hasOwn(MATERIALS, name))).toEqual([]);
    },
  );

  it('have every texture they name', () => {
    const files = Object.values(MATERIALS).flatMap(filesOf);
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((file) => !existsSync(join(assets, file)))).toEqual([]);
  });
});

describe('the models', () => {
  const models = ['characters', 'pieces', 'props'].flatMap((folder) =>
    readdirSync(join(assets, folder))
      .filter((name) => name.endsWith('.glb'))
      .map((name) => `${folder}/${name}`),
  );

  it.each(models)('%s is a valid glTF', async (model) => {
    const { issues } = await validateBytes(new Uint8Array(readFileSync(join(assets, model))));
    expect(issues.messages.filter(({ severity }) => severity === 0)).toEqual([]);
  });

  it.each([
    'rogue-hooded',
    'goblin-skirmisher',
    'goblin-archer',
    'warrior',
    'rogue',
    'hunter',
    'orc-warrior',
    'orc-brute',
  ])('%s keeps its 41 joints', async (id) => {
    const document = await io.read(join(assets, 'characters', `${id}.glb`));
    const skins = document.getRoot().listSkins();
    expect(skins.length).toBeGreaterThan(0);
    expect(skins.map((skin) => skin.listJoints().length)).toEqual(skins.map(() => 41));
  });

  it('gives the skirmisher and its gear one set of opaque textures within the triangle budget', async () => {
    const root = (await io.read(join(assets, 'characters', 'goblin-skirmisher.glb'))).getRoot();
    const nodes = root.listNodes().filter((node) => node.getMesh() !== null);
    expect(nodes.map((node) => node.getName()).sort()).toEqual(['Buckler', 'Knife', 'Skirmisher']);
    const primitives = nodes.flatMap((node) => node.getMesh()?.listPrimitives() ?? []);
    const corners = primitives.reduce((total, part) => {
      const vertices = part.getIndices() ?? part.getAttribute('POSITION');
      if (!vertices) throw new Error('A skirmisher mesh has no vertices');
      return total + vertices.getCount();
    }, 0);
    expect(corners / 3).toBeLessThanOrEqual(10_000);
    const materials = new Set(primitives.map((part) => part.getMaterial()));
    expect(materials.size).toBe(1);
    for (const material of materials) {
      expect(material?.getAlphaMode()).toBe('OPAQUE');
      const surface = material?.getMetallicRoughnessTexture();
      expect(material?.getOcclusionTexture()).toBe(surface);
      for (const texture of [
        material?.getBaseColorTexture(),
        material?.getNormalTexture(),
        surface,
      ]) {
        expect(texture?.getSize()).toEqual([1024, 1024]);
      }
      expect(material?.getEmissiveTexture()).toBeTruthy();
      const specular = material?.getExtension<Specular>('KHR_materials_specular');
      expect(specular?.getSpecularFactor()).toBeCloseTo(0.26);
    }
  });

  it('blends the skirmisher’s body across the joints that bend', async () => {
    const root = (await io.read(join(assets, 'characters', 'goblin-skirmisher.glb'))).getRoot();
    const body = root.listNodes().find((node) => node.getName() === 'Skirmisher');
    const skin = body?.getSkin();
    const part = body?.getMesh()?.listPrimitives()[0];
    const joints = part?.getAttribute('JOINTS_0');
    const weights = part?.getAttribute('WEIGHTS_0');
    if (!skin || !part || !joints || !weights) {
      throw new Error('The skirmisher has no weighted body');
    }
    expect(part.listSemantics().filter((name) => name.startsWith('JOINTS_'))).toEqual(['JOINTS_0']);
    const rogue = (await io.read(join(assets, 'characters', 'rogue-hooded.glb'))).getRoot();
    const names = skin.listJoints().map((joint) => joint.getName());
    expect(skin.listJoints().map((joint) => [joint.getName(), joint.getMatrix()])).toEqual(
      rogue
        .listSkins()[0]
        ?.listJoints()
        .map((joint) => [joint.getName(), joint.getMatrix()]),
    );
    const blended = new Set<string>();
    let weightError = 0;
    for (let vertex = 0; vertex < weights.getCount(); vertex++) {
      const indices = joints.getElement<number[]>(vertex, []);
      const shares = weights.getElement<number[]>(vertex, []);
      weightError = Math.max(
        weightError,
        Math.abs(shares.reduce((sum, share) => sum + share, 0) - 1),
      );
      const anchors = indices
        .filter((_, index) => (shares[index] ?? 0) >= 0.1)
        .map((index) => names[index] ?? '');
      for (const a of anchors) {
        for (const b of anchors) {
          if (a !== b) blended.add(`${a}/${b}`);
        }
      }
    }
    expect(weightError).toBeLessThan(0.001);
    expect(blended).toContain('spine/chest');
    for (const side of ['l', 'r']) {
      expect(blended).toContain(`upperarm.${side}/lowerarm.${side}`);
      expect(blended).toContain(`upperleg.${side}/lowerleg.${side}`);
      expect(blended).toContain(`chest/upperarm.${side}`);
    }
  });

  it('keeps the skirmisher’s arms and torso closed and each leg continuous through the toes', async () => {
    const root = (await io.read(join(assets, 'characters', 'goblin-skirmisher.glb'))).getRoot();
    const body = root.listNodes().find((node) => node.getName() === 'Skirmisher');
    const bones = body?.getSkin()?.listJoints();
    const part = body?.getMesh()?.listPrimitives()[0];
    const positions = part?.getAttribute('POSITION');
    const joints = part?.getAttribute('JOINTS_0');
    const weights = part?.getAttribute('WEIGHTS_0');
    const indices = part?.getIndices();
    if (!bones || !positions || !joints || !weights || !indices) {
      throw new Error('The skirmisher has no weighted triangles');
    }

    // UVs and hard normals can split a vertex. Matching bind positions and joint
    // weights keeps such edges connected in every pose, even with separate indices.
    const vertices = Array.from({ length: positions.getCount() }, (_, vertex) => {
      const weightsOfJoint = new Map<number, number>();
      const shares = weights.getElement<number[]>(vertex, []);
      for (const [k, joint] of joints.getElement<number[]>(vertex, []).entries()) {
        const share = shares[k] ?? 0;
        if (share > 0) weightsOfJoint.set(joint, (weightsOfJoint.get(joint) ?? 0) + share);
      }
      const influences = [...weightsOfJoint].sort(([a], [b]) => a - b);
      const anchors = influences
        .filter(([, share]) => share >= 0.1)
        .map(([joint]) => bones[joint]?.getName());
      const position = positions.getElement<number[]>(vertex, []);
      return { key: JSON.stringify([position, influences]), anchors };
    });

    const along = new Map<string, { faces: number[]; winding: number }>();
    const faces = Array.from({ length: indices.getCount() / 3 }, (_, face) => {
      const corners = AXES.map((i) => {
        const vertex = vertices[indices.getScalar(3 * face + i)];
        if (!vertex) throw new Error('The skirmisher has a triangle with a missing vertex');
        return vertex;
      });
      const edges = corners.map((corner, i) => {
        const next = corners[(i + 1) % 3];
        if (!next) throw new Error('The skirmisher has an incomplete triangle');
        const edge = [corner.key, next.key].sort().join('/');
        const neighbours = along.get(edge) ?? { faces: [], winding: 0 };
        neighbours.faces.push(face);
        neighbours.winding += corner.key < next.key ? 1 : -1;
        along.set(edge, neighbours);
        return neighbours;
      });
      return { corners, edges };
    });

    // Elbows have contributions from the upper and lower arm. Use them to find
    // the arm surfaces without relying on the builder's vertex or face order.
    const elbows = (side: string) =>
      faces.flatMap(({ corners }, face) =>
        corners.some(({ anchors }) =>
          ['upperarm', 'lowerarm'].every((bone) => anchors.includes(`${bone}.${side}`)),
        )
          ? [face]
          : [],
      );
    const left = elbows('l');
    const right = elbows('r');
    const start = left[0];
    if (start === undefined || right.length === 0) throw new Error('Could not find both elbows');
    function surfaceFrom(first: number, within?: ReadonlySet<number>) {
      const surface = new Set([first]);
      for (const face of surface) {
        for (const neighbours of faces[face]?.edges ?? []) {
          for (const neighbour of neighbours.faces) {
            if (!within || within.has(neighbour)) surface.add(neighbour);
          }
        }
      }
      return surface;
    }
    const connected = surfaceFrom(start);
    expect(
      [...left, ...right].every((face) => connected.has(face)),
      'both arms meet',
    ).toBe(true);
    const skin = [...connected].flatMap((face) => faces[face]?.corners ?? []);
    expect(
      skin.some(({ anchors }) => anchors.includes('spine')),
      'the arms meet the torso',
    ).toBe(true);
    // The wrist wraps bend too. Check the skin reached from the elbows so a
    // separate wrap cannot mask a break between the forearm and palm.
    for (const side of ['l', 'r']) {
      expect(
        skin.some(
          ({ anchors }) =>
            anchors.includes(`lowerarm.${side}`) && anchors.includes(`wrist.${side}`),
        ),
        `the forearm blends into wrist.${side}`,
      ).toBe(true);
      expect(
        skin.some(
          ({ anchors }) => anchors.includes(`wrist.${side}`) && anchors.includes(`hand.${side}`),
        ),
        `the wrist blends into hand.${side}`,
      ).toBe(true);
    }
    const badEdges = [...connected]
      .flatMap((face) => faces[face]?.edges ?? [])
      .filter(({ faces, winding }) => faces.length !== 2 || winding !== 0);
    expect(badEdges.length, 'the torso and arms form a closed, consistently wound surface').toBe(0);

    for (const side of ['l', 'r']) {
      // Start on the thigh above the wraps. A bandage can bridge the ankle
      // even when the underlying skin has an open edge or a detached calf.
      const upper = `upperleg.${side}`;
      const lower = `lowerleg.${side}`;
      const knee = faces.findIndex(({ corners }) =>
        corners.some(({ anchors }) => anchors.includes(upper) && anchors.includes(lower)),
      );
      expect(knee).toBeGreaterThanOrEqual(0);
      const connectedLeg = [...surfaceFrom(knee)];
      const leg = connectedLeg.flatMap((face) => faces[face] ?? []);
      const reaches = (a: string, b: string) =>
        leg.some(({ corners }) =>
          corners.some(({ anchors }) => anchors.includes(a) && anchors.includes(b)),
        );
      expect(reaches('hips', upper), `thigh reaches hip on ${side}`).toBe(true);
      expect(reaches(lower, `foot.${side}`), `calf reaches ankle on ${side}`).toBe(true);
      expect(reaches(`foot.${side}`, `toes.${side}`), `arch reaches toes on ${side}`).toBe(true);
      expect(
        leg.every(({ edges }) =>
          edges.every((edge) => edge.faces.length === 2 && edge.winding === 0),
        ),
        `closed leg skin on ${side}`,
      ).toBe(true);
    }
  });
});
