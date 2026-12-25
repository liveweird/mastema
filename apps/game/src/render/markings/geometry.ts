// The flat meshes of a marking: the part of a circle, or the whole one, that a skill lands in. It
// is drawn about the origin, with its middle along +z, and at its true size: every vertex lies
// within what the simulation's hit test reads. No engine here, so that tests run it in Node.

/** The shape of an area: its radius in metres and its whole angle in degrees, 360 for a circle. */
export interface Shape {
  readonly radius: number;
  readonly arc: number;
}

/** A flat triangle mesh: three numbers a vertex, its opacity from 0 to 1, and the corners. */
export interface FlatGeometry {
  readonly positions: number[];
  readonly alphas: number[];
  readonly indices: number[];
}

/** An arc is drawn in straight pieces of no more than this many degrees. */
const PIECE = 6;
/** The rings of the fill, so that its opacity can rise unevenly towards the edge. */
const RINGS = 7;
/** A tooth: how wide at its root and how long, in metres, and how far from the next. */
const TOOTH = { base: 0.16, length: 0.24, apart: 0.4 };

const empty = (): FlatGeometry => ({ positions: [], alphas: [], indices: [] });

/** Adds a vertex at `far` from the origin, `degrees` from +z towards +x. Returns its place. */
function add(to: FlatGeometry, far: number, degrees: number, alpha: number): number {
  const angle = (degrees * Math.PI) / 180;
  to.positions.push(far * Math.sin(angle), 0, far * Math.cos(angle));
  to.alphas.push(alpha);
  return to.alphas.length - 1;
}

const piecesOf = ({ arc }: Shape): number => Math.max(4, Math.ceil(arc / PIECE));

/** An uneven but fixed number from 0 to 1 for a vertex: stains and ash, not a flat paint. */
function mottle(ring: number, piece: number): number {
  const wave = Math.sin(ring * 12.9898 + piece * 78.233) * 43758.5453;
  return wave - Math.floor(wave);
}

/** A band between two distances from the origin, across the whole angle. */
function band(
  to: FlatGeometry,
  shape: Shape,
  distances: readonly number[],
  alphaOf: (ring: number, piece: number) => number,
): void {
  const pieces = piecesOf(shape);
  const first = to.alphas.length;
  for (const [ring, far] of distances.entries()) {
    for (let piece = 0; piece <= pieces; piece++) {
      // The two ends of a whole circle are one place, and take one shade.
      const same = shape.arc >= 360 && piece === pieces ? 0 : piece;
      add(to, far, (piece / pieces - 0.5) * shape.arc, alphaOf(ring, same));
    }
  }
  const across = pieces + 1;
  for (let ring = 0; ring + 1 < distances.length; ring++) {
    for (let piece = 0; piece < pieces; piece++) {
      const a = first + ring * across + piece;
      const b = a + across;
      to.indices.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
}

/** The whole area, darker inside and stronger towards its far edge, unevenly. */
export function fillGeometry(shape: Shape): FlatGeometry {
  const geometry = empty();
  const distances = Array.from({ length: RINGS + 1 }, (_, ring) => (ring / RINGS) * shape.radius);
  band(geometry, shape, distances, (ring, piece) => {
    const rise = ring / RINGS;
    return (0.4 + 0.6 * rise * rise) * (0.6 + 0.4 * mottle(ring, piece));
  });
  return geometry;
}

/** The outline: along the far edge and, for a cone, along both sides, `width` metres inwards. */
export function rimGeometry(shape: Shape, width: number): FlatGeometry {
  const geometry = empty();
  band(geometry, shape, [shape.radius - width, shape.radius], (_, piece) => {
    return 0.75 + 0.25 * mottle(3, piece);
  });
  if (shape.arc >= 360) return geometry;
  const half = shape.arc / 2;
  // Where the inner lines of the two sides meet, on the middle of the cone.
  const mitre = width / Math.sin((half * Math.PI) / 180);
  const end = Math.sqrt(shape.radius * shape.radius - width * width);
  // How far the inner end of a side turns in from its outer edge, in degrees.
  const inwards = (Math.atan2(width, end) * 180) / Math.PI;
  for (const side of [-1, 1]) {
    const apex = add(geometry, 0, 0, 0.3);
    const outer = add(geometry, shape.radius, side * half, 1);
    const inner = add(geometry, shape.radius, side * (half - inwards), 1);
    const joint = add(geometry, mitre, 0, 0.3);
    geometry.indices.push(apex, outer, inner, apex, inner, joint);
  }
  return geometry;
}

/**
 * Teeth that stand inwards from the far edge, inside an outline `width` wide. They show that the
 * attack can no longer be taken back.
 */
export function teethGeometry(shape: Shape, width: number): FlatGeometry {
  const geometry = empty();
  const root = shape.radius - width;
  const length = ((shape.arc * Math.PI) / 180) * root;
  const count = Math.max(1, Math.floor(length / TOOTH.apart));
  const halfBase = ((TOOTH.base / 2 / root) * 180) / Math.PI;
  for (let tooth = 0; tooth < count; tooth++) {
    const middle = ((tooth + 0.5) / count - 0.5) * shape.arc;
    const left = add(geometry, root, middle - halfBase, 1);
    const tip = add(geometry, root - TOOTH.length, middle, 0.35);
    const right = add(geometry, root, middle + halfBase, 1);
    geometry.indices.push(left, tip, right);
  }
  return geometry;
}

/**
 * The two parts of a sight cone of `full` degrees that one of `now` degrees lacks: from each edge of
 * the narrower cone to the same edge of the wider, `from` so far out `to` so far, about +z. It comes
 * beside the body and goes again far out. In metres.
 */
export function blindGeometry(
  full: number,
  now: number,
  { from, to }: { readonly from: number; readonly to: number },
): FlatGeometry {
  const geometry = empty();
  const length = to - from;
  const distances = [from, from + 0.15 * length, from + 0.6 * length, to];
  const alphas = [0, 1, 0.75, 0];
  const wide = (full - now) / 2;
  const pieces = Math.max(1, Math.ceil(wide / PIECE));
  const across = pieces + 1;
  for (const side of [-1, 1]) {
    const first = geometry.alphas.length;
    for (const [ring, far] of distances.entries()) {
      for (let piece = 0; piece <= pieces; piece++) {
        add(geometry, far, side * (now / 2 + (piece / pieces) * wide), alphas[ring] ?? 0);
      }
    }
    for (let ring = 0; ring + 1 < distances.length; ring++) {
      for (let piece = 0; piece < pieces; piece++) {
        const a = first + ring * across + piece;
        const b = a + across;
        geometry.indices.push(a, b, b + 1, a, b + 1, a + 1);
      }
    }
  }
  return geometry;
}
