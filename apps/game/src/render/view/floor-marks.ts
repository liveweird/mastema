// How the marks on the floor look: the ring where one is heard, the mark where one was noticed last,
// and the edges of the sight cone. No engine here, so that tests run it in Node.
import type { FlatGeometry } from '../markings/geometry';
import type { FloorMark } from './limited-view';

export interface MarkLook {
  /** Its radius, in metres. */
  size: number;
  /** How strongly it shows, from 0 to 1. */
  alpha: number;
}

/** A ring opens from one radius to the other, in metres, and is this strong at first. */
const RING = { from: 0.25, to: 1, alpha: 0.5 };
/** The mark of one who was seen: how strong it is on a dark floor, and on one in full light. */
const REMEMBERED = { size: 0.5, dark: 0.42, lit: 0.85 };

export function ringLook({ age, strength }: FloorMark, out: MarkLook): MarkLook {
  // Quickly at first, as a wave on water.
  out.size = RING.from + (RING.to - RING.from) * age * (2 - age);
  out.alpha = RING.alpha * (1 - age) * strength;
  return out;
}

/** `level` is the light level where it lies: what can be seen in the dark drowns on a bright floor. */
export function rememberedLook(
  { age, strength }: FloorMark,
  level: number,
  out: MarkLook,
): MarkLook {
  out.size = REMEMBERED.size;
  const { dark, lit } = REMEMBERED;
  out.alpha = (dark + (lit - dark) * level) * (1 - age * age) * strength;
  return out;
}

const RADIANS = Math.PI / 180;

/** Joins the last two rows of three vertices each: the soft sides and the strong middle. */
function join({ alphas, indices }: FlatGeometry): void {
  const b = alphas.length - 3;
  const a = b - 3;
  for (const side of [0, 1]) {
    indices.push(a + side, b + side, b + side + 1, a + side, b + side + 1, a + side + 1);
  }
}

/**
 * A ring about the origin, `width` wide inwards from its radius and soft on both sides: in so many
 * parts, each over so many degrees, spread evenly.
 */
export function arcsGeometry(
  radius: number,
  width: number,
  parts: number,
  arc: number,
): FlatGeometry {
  const geometry: FlatGeometry = { positions: [], alphas: [], indices: [] };
  const pieces = Math.ceil(arc / 8);
  for (let part = 0; part < parts; part++) {
    for (let piece = 0; piece <= pieces; piece++) {
      const angle = ((part / parts) * 360 + (piece / pieces - 0.5) * arc) * RADIANS;
      for (const across of [0, 0.5, 1]) {
        const far = radius - width * across;
        geometry.positions.push(far * Math.sin(angle), 0, far * Math.cos(angle));
        geometry.alphas.push(across === 0.5 ? 1 : 0);
      }
      if (piece > 0) join(geometry);
    }
  }
  return geometry;
}

/**
 * The two edges of a cone of so many degrees about +z, seen from its point: a soft line each, from
 * so far out to so far, which comes and goes at its ends. In metres.
 */
export function edgesGeometry(
  degrees: number,
  { from, to, width }: { readonly from: number; readonly to: number; readonly width: number },
): FlatGeometry {
  const geometry: FlatGeometry = { positions: [], alphas: [], indices: [] };
  for (const side of [-1, 1]) {
    const angle = (side * degrees * RADIANS) / 2;
    const [x, z] = [Math.sin(angle), Math.cos(angle)];
    for (const [step, [along, alpha]] of (
      [
        [0, 0],
        [1 / 3, 1],
        [2 / 3, 0.8],
        [1, 0],
      ] as const
    ).entries()) {
      const far = from + (to - from) * along;
      for (const across of [-0.5, 0, 0.5]) {
        geometry.positions.push(far * x + across * width * z, 0, far * z - across * width * x);
        geometry.alphas.push(across === 0 ? alpha : 0);
      }
      if (step > 0) join(geometry);
    }
  }
  return geometry;
}
