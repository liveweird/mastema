// The paths as they were before they paid only for what they search: the free cells filled box by
// box, a search that clears the grid, and a look at every cell for the one nearest to a place where
// nobody can stand. They are the measure that the paths are held to (docs/milestones/m4.md, slice 4).
// What no slice changed they import: the sizes of a cell and the fires. The frame, the parts and the
// pockets are those of `flat-grid.ts`.
import {
  type Body,
  type Box,
  CLEARANCE,
  type IWorldQuery,
  type Point,
  type SweepHit,
  WAYPOINTS,
} from '../../src';
import type { Fire } from '../../src/fires';
import { CELL, MARGIN, middleOf } from '../../src/paths/grid';
import { level } from '../../src/sweep';
import { createClearingSearch } from './clearing-search';
import { type Frame, frameOf, partsOf, pocketsOf, sizesOf } from './flat-grid';

/** A place on the floor, as a waypoint was before it had a height. */
export interface FloorPlace {
  x: number;
  z: number;
}

/** What the measure is asked: the way on one floor. */
export interface FloorPaths {
  route(radius: number, from: Point, to: Point, out: FloorPlace[]): number;
}

const FLOOR = { x: 0, y: 0, z: 0 };

/**
 * Whether the straight line comes into a fire, or within `MARGIN` of it, as the measure knows them: it
 * has one floor, and every fire burns on it.
 */
function burnsOn(
  fires: readonly Fire[],
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  body: number,
): boolean {
  const wayX = toX - fromX;
  const wayZ = toZ - fromZ;
  const length = wayX * wayX + wayZ * wayZ;
  for (const { x, z, radius, edge } of fires) {
    const room = Math.max(radius, body + edge) + MARGIN;
    const along = length > 0 ? ((x - fromX) * wayX + (z - fromZ) * wayZ) / length : 0;
    const share = Math.max(0, Math.min(1, along));
    const dx = fromX + wayX * share - x;
    const dz = fromZ + wayZ * share - z;
    if (dx * dx + dz * dz < room * room) return true;
  }
  return false;
}

/**
 * One byte for each cell: 1 where the body can stand, which is where no box in its way comes nearer
 * to the middle of the cell than its radius and `MARGIN`, and no fire burns it.
 */
export function freeCellsBoxByBox(
  frame: Frame,
  boxes: readonly Box[],
  body: Body,
  fires: readonly Fire[] = [],
): Uint8Array {
  const { originX, originZ, columns, rows } = frame;
  const free = new Uint8Array(columns * rows).fill(1);
  const reach = body.radius + MARGIN;
  for (const box of boxes) {
    if (!level(body, FLOOR, box)) continue;
    const { centre, size } = box;
    const minX = centre.x - size.x / 2;
    const maxX = centre.x + size.x / 2;
    const minZ = centre.z - size.z / 2;
    const maxZ = centre.z + size.z / 2;
    // Only cells about the box can be near it.
    const left = Math.max(0, Math.floor((minX - reach - originX) / CELL));
    const right = Math.min(columns - 1, Math.floor((maxX + reach - originX) / CELL));
    const top = Math.max(0, Math.floor((minZ - reach - originZ) / CELL));
    const bottom = Math.min(rows - 1, Math.floor((maxZ + reach - originZ) / CELL));
    for (let row = top; row <= bottom; row += 1) {
      const z = middleOf(originZ, row);
      const dz = Math.max(minZ - z, z - maxZ, 0);
      for (let column = left; column <= right; column += 1) {
        const x = middleOf(originX, column);
        const dx = Math.max(minX - x, x - maxX, 0);
        if (dx * dx + dz * dz < reach * reach) free[row * columns + column] = 0;
      }
    }
  }
  for (let cell = 0; cell < free.length; cell += 1) {
    const x = middleOf(originX, cell % columns);
    const z = middleOf(originZ, Math.floor(cell / columns));
    if (burnsOn(fires, x, z, x, z, body.radius)) free[cell] = 0;
  }
  return free;
}

/** How many cells to each side of a place are looked at for one that it leads to straight. */
const NEAR = 3;
/** Any connected part of the grid. */
const ANY = -1;

/** The grid for bodies of one radius. */
interface Grid {
  readonly radius: number;
  readonly free: Uint8Array;
  /** The connected part of each free cell. */
  readonly parts: Int32Array;
  /** 1 for each part that the body can leave, though no step of the grid does. */
  readonly pockets: Uint8Array;
  /** The part with the most cells: the open floor. */
  readonly largest: number;
  /** The body as movement sweeps it: what stops this stops the character. */
  readonly grown: Body;
  /** The body as a way is pulled straight with: as much room as a free cell keeps. */
  readonly roomy: Body;
}

/** Where a way meets the grid. */
interface End {
  cell: number;
  /** Whether the place itself leads straight to the cell, and so belongs to the way. */
  joined: boolean;
}

/**
 * The ways through a world of these boxes, for bodies of these radii, round the fires. `world` sweeps
 * through the same boxes.
 */
export function pathsOverTheWholeGrid(
  world: Pick<IWorldQuery, 'sweep'>,
  boxes: readonly Box[],
  bodies: readonly Body[],
  fires: readonly Fire[] = [],
): FloorPaths {
  const frame = frameOf(boxes, bodies, fires);
  const { originX, originZ, columns, rows } = frame;
  const search = createClearingSearch(columns, rows);

  // Scratch for one question.
  const cells = new Int32Array(columns * rows);
  /** The places of the way, from one end to the other. */
  const lineX = new Float64Array(columns * rows + 2);
  const lineZ = new Float64Array(columns * rows + 2);
  const first: End = { cell: -1, joined: false };
  const second: End = { cell: -1, joined: false };
  const start = { x: 0, y: 0, z: 0 };
  const goal = { x: 0, y: 0, z: 0 };
  const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };

  /** Whether nothing stops the body on the straight line between the two places. */
  const clear = (body: Body, x: number, z: number, toX: number, toZ: number): boolean => {
    start.x = x;
    start.z = z;
    goal.x = toX;
    goal.z = toZ;
    return !world.sweep(body, start, goal, hit);
  };

  /** Whether a way may go straight between the two places: nothing stops the body, or burns it. */
  const open = ({ radius }: Grid, body: Body, x: number, z: number, toX: number, toZ: number) =>
    !burnsOn(fires, x, z, toX, toZ, radius) && clear(body, x, z, toX, toZ);

  const column = (cell: number): number => middleOf(originX, cell % columns);
  const row = (cell: number): number => middleOf(originZ, (cell - (cell % columns)) / columns);

  const gridOf = (radius: number): Grid => {
    // The tallest of a radius, so that nothing is in the way of one that the grid forgot.
    const height = Math.max(
      ...bodies.filter((body) => body.radius === radius).map((body) => body.height),
    );
    const free = freeCellsBoxByBox(frame, boxes, { radius, height }, fires);
    const parts = partsOf(frame, free);
    const sizes = sizesOf(parts);
    const grown = { radius: radius + CLEARANCE, height };
    const leads = (from: number, to: number): boolean =>
      clear(grown, column(from), row(from), column(to), row(to));
    return {
      radius,
      free,
      parts,
      pockets: pocketsOf(frame, parts, sizes, NEAR, leads),
      largest: sizes.indexOf(Math.max(...sizes)),
      grown,
      roomy: { radius: radius + MARGIN, height },
    };
  };
  const grids = [...new Set(bodies.map(({ radius }) => radius))].map(gridOf);
  const squared = (cell: number, { x, z }: Point): number =>
    (column(cell) - x) * (column(cell) - x) + (row(cell) - z) * (row(cell) - z);
  const within = (value: number, count: number): number => Math.max(0, Math.min(count - 1, value));

  // The search for the cell that one place meets: what `meet` asks, and what `offer` has found.
  let grid: Grid;
  let place: Point;
  let part = ANY;
  let nearest = Infinity;
  let met = -1;

  /** Takes the cell when it is the nearest yet, is wanted and, if `straight`, leads there. */
  const offer = (cell: number, straight: boolean): void => {
    const own = grid.parts[cell] ?? ANY;
    if (grid.free[cell] !== 1 || (part !== ANY && own !== part)) return;
    // A cell that need not be led to is never one of a pocket, where no way would go on.
    if (!straight && grid.pockets[own] === 1) return;
    const far = squared(cell, place);
    if (far >= nearest) return;
    if (straight && !clear(grid.grown, place.x, place.z, column(cell), row(cell))) return;
    nearest = far;
    met = cell;
  };

  /**
   * Writes into `end` the nearest free cell that the place leads straight to, of the given part. A
   * place where the body cannot stand, or would burn, gets the nearest free cell of all but the pockets, when any
   * part will do. Returns false when there is neither.
   */
  const meet = (on: Grid, at: Point, end: End, of: number): boolean => {
    grid = on;
    place = at;
    part = of;
    nearest = Infinity;
    met = -1;
    const atColumn = within(Math.floor((at.x - originX) / CELL), columns);
    const atRow = within(Math.floor((at.z - originZ) / CELL), rows);
    // Its own cell first: it is mostly the answer, and then few others need a sweep.
    offer(atRow * columns + atColumn, true);
    for (let down = atRow - NEAR; down <= atRow + NEAR; down += 1) {
      for (let across = atColumn - NEAR; across <= atColumn + NEAR; across += 1) {
        if (down < 0 || down >= rows || across < 0 || across >= columns) continue;
        offer(down * columns + across, true);
      }
    }
    // Nothing leads into a fire, though it may be left straight.
    end.joined = met >= 0 && !burnsOn(fires, at.x, at.z, at.x, at.z, on.radius);
    // Never of one part only: with nothing to lead there, that could be beyond a wall.
    if (!end.joined && of === ANY && !open(on, on.grown, at.x, at.z, at.x, at.z)) {
      for (let cell = 0; cell < on.free.length; cell += 1) offer(cell, false);
    }
    end.cell = met;
    return met >= 0;
  };

  /**
   * Meets both places with cells that have a way between them. The nearest cell of a place may lie
   * in a pocket: then that place takes a cell of the other's part, and when both lie in pockets,
   * both take a cell of the open floor.
   */
  const meetBoth = (on: Grid, a: Point, b: Point): boolean => {
    if (!meet(on, a, first, ANY) || !meet(on, b, second, ANY)) return false;
    const goalPart = on.parts[second.cell] ?? ANY;
    if (on.parts[first.cell] === goalPart) return true;
    if (meet(on, a, first, goalPart)) return true;
    meet(on, a, first, ANY);
    if (meet(on, b, second, on.parts[first.cell] ?? ANY)) return true;
    return meet(on, a, first, on.largest) && meet(on, b, second, on.largest);
  };

  /** How many places the line holds. */
  let length = 0;
  const add = (x: number, z: number): void => {
    lineX[length] = x;
    lineZ[length] = z;
    length += 1;
  };

  /**
   * Drops each place of the line whose neighbours see each other. What is left is where the line
   * bends round something.
   */
  const pull = (on: Grid): void => {
    let kept = 1;
    for (let next = 2; next < length; next += 1) {
      const fromX = lineX[kept - 1] ?? 0;
      const fromZ = lineZ[kept - 1] ?? 0;
      if (open(on, on.roomy, fromX, fromZ, lineX[next] ?? 0, lineZ[next] ?? 0)) continue;
      lineX[kept] = lineX[next - 1] ?? 0;
      lineZ[kept] = lineZ[next - 1] ?? 0;
      kept += 1;
    }
    lineX[kept] = lineX[length - 1] ?? 0;
    lineZ[kept] = lineZ[length - 1] ?? 0;
    length = kept + 1;
  };

  /** Whether the way goes straight on through the cell at `at` of the cells found. */
  const straightOn = (at: number, found: number): boolean =>
    at > 0 &&
    at < found - 1 &&
    (cells[at] ?? 0) - (cells[at - 1] ?? 0) === (cells[at + 1] ?? 0) - (cells[at] ?? 0);

  const write = (out: FloorPlace[], at: number, x: number, z: number): void => {
    const waypoint = out[at];
    if (!waypoint) {
      out[at] = { x, z };
      return;
    }
    waypoint.x = x;
    waypoint.z = z;
  };

  const gridFor = (radius: number): Grid => {
    const one = grids.find((grid) => grid.radius === radius);
    if (!one) throw new Error(`no paths were made for a radius of ${String(radius)}`);
    return one;
  };

  return {
    route(radius: number, from: Point, to: Point, out: FloorPlace[]): number {
      const on = gridFor(radius);
      // The straight way, and one who is there already.
      const there = from.x === to.x && from.z === to.z;
      if (there || open(on, on.roomy, from.x, from.z, to.x, to.z)) {
        write(out, 0, to.x, to.z);
        return 1;
      }

      // The way is always worked out from the same end, so that the way back is the same way.
      const swapped = to.x < from.x || (to.x === from.x && to.z < from.z);
      const a = swapped ? to : from;
      const b = swapped ? from : to;
      if (!meetBoth(on, a, b)) return 0;
      const found = search(on.free, first.cell, second.cell, cells);
      if (found === 0) return 0;

      length = 0;
      if (first.joined) add(a.x, a.z);
      for (let at = 0; at < found; at += 1) {
        const cell = cells[at] ?? 0;
        // A straight run of cells is one straight leg, so only its ends can be where the way bends.
        if (!straightOn(at, found)) add(column(cell), row(cell));
      }
      if (second.joined) add(b.x, b.z);
      if (length > 1) pull(on);

      // Read from the caller's end. What it stands on is no waypoint.
      let count = 0;
      let lastX = from.x;
      let lastZ = from.z;
      for (let at = 0; at < length && count < WAYPOINTS; at += 1) {
        const index = swapped ? length - 1 - at : at;
        const x = lineX[index] ?? 0;
        const z = lineZ[index] ?? 0;
        if (x === lastX && z === lastZ) continue;
        write(out, count, x, z);
        count += 1;
        lastX = x;
        lastZ = z;
      }
      // Nothing to walk: the body is at the end of the way, which is not the same as having none.
      if (count > 0) return count;
      write(out, 0, from.x, from.z);
      return 1;
    },
  };
}
