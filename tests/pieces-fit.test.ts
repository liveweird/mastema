// A piece's model and its boxes are one thing: the boxes block bodies, sight and light, and cast
// the shadows, so the model has to stay where they are.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { NodeIO } from '@gltf-transform/core';
import { validateBytes } from 'gltf-validator';
import { beforeAll, describe, expect, it } from 'vitest';

import { STEP } from '../packages/sim/src/world-query.ts';

import { createIO, pieceGlb } from '../tools/assets/gltf.mjs';
import { PROPS } from '../tools/assets/kaykit.mjs';
import { pieceJson } from '../tools/assets/piece-json.mjs';
import { buildPiece, PIECES } from '../tools/assets/pieces/index.mjs';

const root = join(import.meta.dirname, '..');
const assets = join(root, 'assets');

/** How far a model may stick out of its boxes, and its boxes past the model, in metres. */
const LEEWAY = 0.05;
/** Room for the rounding of quantised positions. */
const ROUNDING = 0.002;
const TRIANGLES = 5000;

/** The pieces that nothing bumps into: they have no boxes. */
const DRAWN_ONLY = [
  'floor-slab-a',
  'floor-slab-b',
  'floor-slab-c',
  'kaykit-candles',
  'kaykit-floor',
  'kaykit-torch',
  'steps',
];

type Vector = readonly [number, number, number];
interface Box {
  readonly min: Vector;
  readonly max: Vector;
}
interface Named {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
interface PieceFile {
  readonly id: string;
  readonly model: string;
  readonly fades: boolean;
  readonly boxes: readonly { readonly centre: Named; readonly size: Named }[];
}

const cornersOf = ({ centre, size }: PieceFile['boxes'][number]): Box => ({
  min: [centre.x - size.x / 2, centre.y - size.y / 2, centre.z - size.z / 2],
  max: [centre.x + size.x / 2, centre.y + size.y / 2, centre.z + size.z / 2],
});

const AXES = [0, 1, 2] as const;

function distance(point: Vector, { min, max }: Box): number {
  const out = AXES.map((i) => Math.max(min[i] - point[i], 0, point[i] - max[i]));
  return Math.sqrt(out.reduce((sum, value) => sum + value * value, 0));
}

function bounds(points: readonly Vector[]): Box {
  const along = (i: 0 | 1 | 2) => points.map((point) => point[i]);
  const least = (i: 0 | 1 | 2) => along(i).reduce((a, b) => Math.min(a, b), Infinity);
  const most = (i: 0 | 1 | 2) => along(i).reduce((a, b) => Math.max(a, b), -Infinity);
  return { min: [least(0), least(1), least(2)], max: [most(0), most(1), most(2)] };
}

/** How a model and its boxes disagree. */
function misfits(points: readonly Vector[], boxes: readonly Box[]): string[] {
  if (boxes.length === 0) return [];
  const problems: string[] = [];
  const worst = points.reduce(
    (most, point) => Math.max(most, Math.min(...boxes.map((box) => distance(point, box)))),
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

/** Whether any of a triangle lies in a box: the box's six sides cut it down to what is inside. */
function reaches(triangle: Triangle, { min, max }: Box): boolean {
  let shape: readonly Vector[] = triangle;
  for (const i of AXES) shape = cut(cut(shape, i, 1, min[i]), i, -1, max[i]);
  return shape.length > 0;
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
function depth(a: PieceFile['boxes'][number], b: PieceFile['boxes'][number]): number {
  return Math.min(
    ...(['x', 'y', 'z'] as const).map(
      (axis) => (a.size[axis] + b.size[axis]) / 2 - Math.abs(a.centre[axis] - b.centre[axis]),
    ),
  );
}

/** The pairs of boxes that meet by less than 5 cm, or stand less than 5 cm apart. */
function loose(boxes: PieceFile['boxes']): string[] {
  return boxes.flatMap((a, i) =>
    boxes.slice(i + 1).flatMap((b, j) => {
      const value = depth(a, b);
      const fine = value >= 0.05 - 1e-9 || value <= -0.05 + 1e-9;
      return fine ? [] : [`boxes ${String(i)} and ${String(i + j + 1)}: ${value.toFixed(4)} m`];
    }),
  );
}

const pieces = ['pieces', 'props'].flatMap((folder) =>
  readdirSync(join(assets, folder))
    .filter((name) => name.endsWith('.json'))
    .map((name) => ({
      folder,
      file: JSON.parse(readFileSync(join(assets, folder, name), 'utf8')) as PieceFile,
    })),
);
const byId = (id: string) => {
  const found = pieces.find(({ file }) => file.id === id);
  if (!found) throw new Error(`No piece ${id}`);
  return found.file;
};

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
  it('is a model and a JSON file of the same name', () => {
    for (const folder of ['pieces', 'props']) {
      const names = readdirSync(join(assets, folder));
      const of = (end: string) =>
        names.filter((name) => name.endsWith(end)).map((name) => name.slice(0, -end.length));
      expect(of('.glb')).toEqual(of('.json'));
    }
    for (const { folder, file } of pieces) expect(file.model).toBe(`${folder}/${file.id}.glb`);
  });

  it('has boxes unless it is only drawn', () => {
    const without = pieces.filter(({ file }) => file.boxes.length === 0).map(({ file }) => file.id);
    expect(without.sort()).toEqual(DRAWN_ONLY);
  });

  it('has no box thinner than a room allows', () => {
    for (const { file } of pieces) {
      for (const { size } of file.boxes) {
        expect(Math.min(size.x, size.y, size.z), file.id).toBeGreaterThanOrEqual(0.05);
      }
    }
  });

  it.each(pieces.map(({ file }) => [file.id, file] as const))(
    '%s stays within 5 cm of its boxes',
    async (_, file) => {
      const points = (await trianglesOf(file.model)).flat();
      expect(misfits(points, file.boxes.map(cornersOf))).toEqual([]);
    },
  );

  it.each(pieces.map(({ file }) => [file.id, file] as const))(
    '%s has something drawn near every side of every box',
    async (_, file) => {
      const triangles = await trianglesOf(file.model);
      const bare = file.boxes.flatMap((box, i) =>
        bareSides(triangles, cornersOf(box)).map((side) => `box ${String(i)}, side ${side}`),
      );
      expect(bare).toEqual([]);
    },
  );

  // As the boxes of a room must: in between, sight would slip along the plane two boxes share.
  it.each(pieces.map(({ file }) => [file.id, file] as const))(
    '%s has boxes that overlap by 5 cm or more where they meet, and stand clear otherwise',
    (_, file) => {
      expect(loose(file.boxes)).toEqual([]);
    },
  );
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

describe('the JSON of a piece', () => {
  it('keeps every edge of a box to the millimetre', () => {
    const box = { min: [0.465, -0.05, -0.15], max: [0.65, 2.65, 0.5] } as const;
    const written = JSON.parse(
      pieceJson('pieces', { id: 'a', fades: false }, [box]).toString(),
    ) as PieceFile;
    const [read] = written.boxes.map(cornersOf);
    for (const i of AXES) {
      expect(read?.min[i]).toBeCloseTo(box.min[i], 9);
      expect(read?.max[i]).toBeCloseTo(box.max[i], 9);
    }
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
    expect(inside('gate', [0, 1, 0])).toBe(false);
    expect(inside('gate', [0.2, 1.4, 0])).toBe(false);
    expect(inside('gate', [0.1, 1, 0])).toBe(true);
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
  const materials = Object.keys(
    JSON.parse(readFileSync(join(root, 'tools/assets/materials.json'), 'utf8')) as object,
  );

  it.each(PIECES.map((piece) => [piece.id, piece] as const))(
    '%s is what its script builds, under 5,000 triangles',
    async (id, piece) => {
      const { mesh, boxes } = buildPiece(piece);
      expect(mesh.triangles).toBeLessThan(TRIANGLES);
      // The same bytes: a build is repeatable, and nobody changed a script without building.
      const committed = (end: string) => readFileSync(join(assets, 'pieces', `${id}.${end}`));
      expect((await pieceGlb(io, id, mesh)).equals(committed('glb'))).toBe(true);
      expect(pieceJson('pieces', piece, boxes).equals(committed('json'))).toBe(true);
    },
  );

  // Their models need the sources to build, their boxes do not.
  it.each(PROPS.map((prop) => [prop.id, prop] as const))(
    'the JSON of %s is what its script writes',
    (id, prop) => {
      const committed = readFileSync(join(assets, 'props', `${id}.json`), 'utf8');
      expect(committed).toBe(pieceJson('props', prop, prop.boxes).toString());
    },
  );

  it.each(PIECES.map(({ id }) => id))('%s has tangents, UVs and known materials', async (id) => {
    const document = await io.read(join(assets, 'pieces', `${id}.glb`));
    for (const mesh of document.getRoot().listMeshes()) {
      for (const primitive of mesh.listPrimitives()) {
        expect(primitive.listSemantics().sort()).toEqual([
          'NORMAL',
          'POSITION',
          'TANGENT',
          'TEXCOORD_0',
        ]);
        expect(materials).toContain(primitive.getMaterial()?.getName());
      }
    }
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

  it.each(['knight', 'rogue-hooded'])('%s keeps its 41 joints and 76 clips', async (id) => {
    const document = await io.read(join(assets, 'characters', `${id}.glb`));
    const skins = document.getRoot().listSkins();
    expect(skins.length).toBeGreaterThan(0);
    expect(skins.map((skin) => skin.listJoints().length)).toEqual(skins.map(() => 41));
    expect(document.getRoot().listAnimations()).toHaveLength(76);
  });
});
