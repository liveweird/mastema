// The simple shapes of a look, as triangles: a closed skin drawn over rings, one above the other. A
// blade, an ear, a skull and a rag are all this. No engine here, so that tests run it in Node.
import type { Field, Ring, Shape } from '@mastema/contracts';

import { fieldAt } from './palette';

type Vector = [number, number, number];

/** Three corners for each triangle, none shared: how the engine wants a mesh. */
export interface Skin {
  readonly positions: number[];
  readonly normals: number[];
  /** Where in the palette each corner takes its colour. */
  readonly uvs: number[];
  /** The same for a texture that repeats, in units of the file. */
  readonly wraps: number[];
}

const minus = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = ([a, b, c]: Vector, [x, y, z]: Vector): Vector => [
  b * z - c * y,
  c * x - a * z,
  a * y - b * x,
];
const unit = ([x, y, z]: Vector): Vector => {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
};

/** Turns about x, then y, then z, as the engine does with angles in degrees. */
function turner({ x, y, z }: Shape['turn']): (point: Vector) => Vector {
  const [a, b, c] = [x, y, z].map((degrees) => (degrees * Math.PI) / 180) as Vector;
  return ([px, py, pz]) => {
    const [y1, z1] = [py * Math.cos(a) - pz * Math.sin(a), py * Math.sin(a) + pz * Math.cos(a)];
    const [x2, z2] = [px * Math.cos(b) + z1 * Math.sin(b), z1 * Math.cos(b) - px * Math.sin(b)];
    return [x2 * Math.cos(c) - y1 * Math.sin(c), x2 * Math.sin(c) + y1 * Math.cos(c), z2];
  };
}

/** One corner of a triangle: which point, and how high its ring is. */
interface Corner {
  readonly point: number;
  readonly up: number;
}

/** Where a texture that repeats lies on a face, seen along the axis that the face looks along most. */
function wrapped([x, y, z]: Vector, normal: Vector): [number, number] {
  const [a, b, c] = normal.map(Math.abs) as Vector;
  if (a >= b && a >= c) return [z, y];
  return b >= c ? [x, z] : [x, y];
}

const corner = ({ up, x, z, wide, deep }: Ring, share: number): Vector => {
  const angle = share * 2 * Math.PI;
  return [x + (Math.cos(angle) * wide) / 2, up, z + (Math.sin(angle) * deep) / 2];
};

/** Adds one shape to a skin. `mirror` puts it on the other side, with x the other way. */
function add(skin: Skin, shape: Shape, field: Field, mirror: boolean): void {
  const { at, turn, sides, sharp, rings } = shape;
  const turned = turner(turn);
  const place = (point: Vector): Vector => {
    const [x, y, z] = turned(point);
    return [(x + at.x) * (mirror ? -1 : 1), y + at.y, z + at.z];
  };
  const [first, last] = [rings[0], rings.at(-1)];
  if (!first || !last) return;
  const points = rings.flatMap((ring) =>
    Array.from({ length: sides }, (_, i) => place(corner(ring, i / sides))),
  );
  // The middles of the two ends.
  const ends = points.length;
  points.push(place([first.x, first.up, first.z]), place([last.x, last.up, last.z]));

  const faces: [Corner, Corner, Corner][] = [];
  for (let side = 0; side < sides; side++) {
    const on = (ring: number, by: number): Corner => ({
      point: ring * sides + ((side + by) % sides),
      up: rings[ring]?.up ?? 0,
    });
    const top = rings.length - 1;
    for (let ring = 0; ring < top; ring++) {
      faces.push([on(ring, 0), on(ring + 1, 0), on(ring + 1, 1)]);
      faces.push([on(ring, 0), on(ring + 1, 1), on(ring, 1)]);
    }
    const middle = (end: number, up: number): Corner => ({ point: ends + end, up });
    faces.push([middle(0, first.up), on(0, 0), on(0, 1)]);
    faces.push([middle(1, last.up), on(top, 1), on(top, 0)]);
  }

  const facing = ([a, b, c]: readonly Corner[]): Vector => {
    const [p, q, r] = [a, b, c].map((each) => points[each?.point ?? 0] ?? [0, 0, 0]) as [
      Vector,
      Vector,
      Vector,
    ];
    return cross(minus(q, p), minus(r, p));
  };
  const round = points.map((): Vector => [0, 0, 0]);
  for (const face of faces) {
    const normal = facing(face);
    for (const { point } of face) {
      const [x, y, z] = round[point] ?? [0, 0, 0];
      round[point] = [x + normal[0], y + normal[1], z + normal[2]];
    }
  }

  const height = last.up - first.up || 1;
  for (const face of faces) {
    const flat = facing(face);
    // Two rings may meet in a point, and then there is no face.
    if (Math.hypot(...flat) < 1e-12) continue;
    for (const { point, up } of mirror ? face.toReversed() : face) {
      const place = points[point] ?? [0, 0, 0];
      const normal = unit(sharp ? flat : (round[point] ?? flat));
      skin.positions.push(...place);
      // The faces of a mirrored shape look inwards until they are turned.
      skin.normals.push(...normal.map((x) => x * (mirror ? -1 : 1)));
      skin.uvs.push(...fieldAt(field, (last.up - up) / height));
      skin.wraps.push(...wrapped(place, flat));
    }
  }
}

/** One skin over all of these shapes, in the colours of the palette. */
export function skinOf(shapes: readonly Shape[], palette: readonly Field[]): Skin {
  const skin: Skin = { positions: [], normals: [], uvs: [], wraps: [] };
  for (const shape of shapes) {
    const field = palette.find(({ what }) => what === shape.what);
    if (!field) throw new Error(`The palette has no '${shape.what}'`);
    add(skin, shape, field, false);
    if (shape.mirrored) add(skin, shape, field, true);
  }
  return skin;
}
