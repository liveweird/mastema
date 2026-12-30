// How far a sound goes in a place with doorways (docs/design/senses.md, ADR 0011): straight within an
// area, and from one area to another through the doorways, straight from doorway to doorway. A shut
// door adds to the way, and a web adds nothing. Only `+`, `<` and `Math.sqrt` decide, so every engine finds the same way.
import type { RoomArea, RoomDoorway } from '@mastema/contracts';

import { createNear } from './near';
import type { Point } from './world-query';

/** The straight way between two points, in metres. */
export function straightWay(from: Point, to: Point): number {
  const x = to.x - from.x;
  const y = to.y - from.y;
  const z = to.z - from.z;
  return Math.sqrt(x * x + y * y + z * z);
}

export interface Sound {
  /**
   * How far a sound goes from one point to another, in metres: never less than the straight way, as
   * long one way as the other, and Infinity where no doorway leads.
   */
  readonly way: (from: Point, to: Point) => number;
  /**
   * Works the ways between the doorways out again, for these doors: 1 by doorway while shut. A web
   * muffles nothing, whole or cut.
   */
  readonly work: (shut: readonly number[]) => void;
}

/** From a point to the middle of a doorway, at the point's own height as far as the doorway goes. */
function leg({ x, y, z }: Point, { centre, size }: RoomDoorway): number {
  const height = Math.min(centre.y + size.y / 2, Math.max(centre.y - size.y / 2, y));
  const dx = centre.x - x;
  const dy = height - y;
  const dz = centre.z - z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** Whether a point lies in an area, its border counted. */
const holds = ({ centre, size }: RoomArea, { x, y, z }: Point): boolean =>
  x >= centre.x - size.x / 2 &&
  x <= centre.x + size.x / 2 &&
  y >= centre.y - size.y / 2 &&
  y <= centre.y + size.y / 2 &&
  z >= centre.z - size.z / 2 &&
  z <= centre.z + size.z / 2;

/**
 * Which of these areas a point is in: the place of the first of the list that holds it, its border
 * counted, or -1. It reads the list for as long as it lives, and a question allocates nothing.
 */
export function createAreaAt(areas: readonly RoomArea[]): (point: Point) => number {
  const near = createNear(areas);
  return (point) => {
    const found = near.find(point, point, 0);
    let first = -1;
    for (let k = 0; k < found; k += 1) {
      const place = near.found[k] ?? 0;
      const area = areas[place];
      if ((first < 0 || place < first) && area && holds(area, point)) first = place;
    }
    return first;
  };
}

/**
 * The ways of sound of these areas and doorways, with every door open until `work` is asked. It
 * reads both lists for as long as it lives. All that it needs is made here, once.
 */
export function createSound(
  areas: readonly RoomArea[],
  doorways: readonly RoomDoorway[],
  muffles: number,
): Sound {
  const count = doorways.length;
  const areaAt = createAreaAt(areas);
  /** By area: the places of the doorways that join it. */
  const joining: number[][] = areas.map(() => []);
  for (const [place, { between }] of doorways.entries()) {
    for (const area of new Set(between)) joining[area]?.push(place);
  }
  /**
   * By `i × count + j`: from the middle of doorway i to that of j where an area has both, and
   * Infinity where none has.
   */
  const steps = new Float64Array(count * count).fill(Infinity);
  for (const places of joining) {
    for (const i of places) {
      for (const j of places) {
        const [one, other] = [doorways[i], doorways[j]];
        if (one && other) steps[i * count + j] = straightWay(one.centre, other.centre);
      }
    }
  }
  /** By doorway: what its door adds to a way that passes it. */
  const added = new Float64Array(count);
  /**
   * By `i × count + j`: the shortest chain of steps from doorway i to j, with what each doorway after
   * i adds. 0 from a doorway to itself, and Infinity where no chain leads.
   */
  const chains = new Float64Array(count * count);

  const work = (shut: readonly number[]): void => {
    for (let i = 0; i < count; i += 1) {
      added[i] = shut[i] === 1 && doorways[i]?.door !== 'web' ? muffles : 0;
    }
    for (let i = 0; i < count; i += 1) {
      for (let j = 0; j < count; j += 1) {
        chains[i * count + j] = i === j ? 0 : (steps[i * count + j] ?? 0) + (added[j] ?? 0);
      }
    }
    // Floyd and Warshall, always in this order.
    for (let k = 0; k < count; k += 1) {
      for (let i = 0; i < count; i += 1) {
        const first = chains[i * count + k] ?? 0;
        for (let j = 0; j < count; j += 1) {
          const by = first + (chains[k * count + j] ?? 0);
          if (by < (chains[i * count + j] ?? 0)) chains[i * count + j] = by;
        }
      }
    }
  };

  /** The shortest way from a point in one area to a point in another, through the doorways. */
  const through = (from: Point, one: number, to: Point, other: number): number => {
    let least = Infinity;
    for (const i of joining[one] ?? []) {
      const start = doorways[i];
      if (!start) continue;
      const toStart = leg(from, start) + (added[i] ?? 0);
      for (const j of joining[other] ?? []) {
        const end = doorways[j];
        if (!end) continue;
        const way = toStart + (chains[i * count + j] ?? 0) + leg(to, end);
        if (way < least) least = way;
      }
    }
    return least;
  };

  work([]);
  return {
    work,
    way: (from, to) => {
      const straight = straightWay(from, to);
      const one = areaAt(from);
      const other = areaAt(to);
      if (one === other || one < 0 || other < 0) return straight;
      // Always reckoned from the point in the area that comes first: a sum taken the other way about
      // may differ in its last bit.
      const way = one < other ? through(from, one, to, other) : through(to, other, from, one);
      return Math.max(straight, way);
    },
  };
}
