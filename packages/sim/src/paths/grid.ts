// The floor as cells, and which of them a body of one size can stand in (ADR 0008). The grid is
// worked out from the boxes of the setup, so it is no state of a run.
import { createNear, type Near } from '../near';
import { level } from '../sweep';
import type { Fire } from '../fires';
import type { Body, Box, SweepHit, Waypoint } from '../world-query';

/** The side of a cell, in metres. A power of 2, so that the middle of every cell is exact. */
export const CELL = 0.25;
/** How much more than its radius a body keeps from a box to go through a cell, in metres. */
export const MARGIN = 0.05;

/** Where the cells lie. A cell's number is its row, along z, times `columns`, plus its column. */
export interface Frame {
  readonly originX: number;
  readonly originZ: number;
  readonly columns: number;
  readonly rows: number;
}

const FLOOR = { x: 0, y: 0, z: 0 };
/** The cells to a side of the piece of the floor that the near grid is asked about at once: 2 m. */
const PIECE = 8;

/**
 * The cells that hold every fire and every box in the way of any of the bodies, with a ring of free cells around
 * them. So a way round the outermost box lies in the grid too. With nothing in the way there is no
 * cell: every way is straight.
 */
export function frameOf(
  boxes: readonly Box[],
  bodies: readonly Body[],
  fires: readonly Fire[] = [],
): Frame {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const box of boxes) {
    if (!bodies.some((body) => level(body, FLOOR, box))) continue;
    const { centre, size } = box;
    minX = Math.min(minX, centre.x - size.x / 2);
    minZ = Math.min(minZ, centre.z - size.z / 2);
    maxX = Math.max(maxX, centre.x + size.x / 2);
    maxZ = Math.max(maxZ, centre.z + size.z / 2);
  }
  for (const { x, z, radius } of fires) {
    minX = Math.min(minX, x - radius);
    minZ = Math.min(minZ, z - radius);
    maxX = Math.max(maxX, x + radius);
    maxZ = Math.max(maxZ, z + radius);
  }
  if (minX > maxX || bodies.length === 0) return { originX: 0, originZ: 0, columns: 0, rows: 0 };
  const around = Math.max(...bodies.map(({ radius }) => radius)) + MARGIN + CELL;
  const originX = Math.floor((minX - around) / CELL) * CELL;
  const originZ = Math.floor((minZ - around) / CELL) * CELL;
  return {
    originX,
    originZ,
    columns: Math.ceil((maxX + around - originX) / CELL),
    rows: Math.ceil((maxZ + around - originZ) / CELL),
  };
}

/** The place along one axis of the middle of a column or a row. */
export const middleOf = (origin: number, index: number): number => origin + (index + 0.5) * CELL;

/** The columns from `left` to `right` of the rows from `top` to `bottom`, both ends counted. */
interface Cells {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Closes each of the cells whose middle comes nearer to the box than `reach`. */
function closeAbout(
  free: Uint8Array,
  { originX, originZ, columns }: Frame,
  { centre, size }: Box,
  reach: number,
  cells: Cells,
): void {
  const minX = centre.x - size.x / 2;
  const maxX = centre.x + size.x / 2;
  const minZ = centre.z - size.z / 2;
  const maxZ = centre.z + size.z / 2;
  // Only cells about the box can be near it.
  const left = Math.max(cells.left, Math.floor((minX - reach - originX) / CELL));
  const right = Math.min(cells.right, Math.floor((maxX + reach - originX) / CELL));
  const top = Math.max(cells.top, Math.floor((minZ - reach - originZ) / CELL));
  const bottom = Math.min(cells.bottom, Math.floor((maxZ + reach - originZ) / CELL));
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

/**
 * One byte for each cell: 1 where the body can stand, which is where no box in its way comes nearer
 * to the middle of the cell than its radius and `MARGIN`, and no fire burns it. It takes the floor
 * piece by piece and looks at the boxes that `near`, the grid of the same boxes, finds about each.
 */
export function freeCells(
  frame: Frame,
  boxes: readonly Box[],
  body: Body,
  fires: readonly Fire[] = [],
  near: Near = createNear(boxes),
): Uint8Array {
  const { originX, originZ, columns, rows } = frame;
  const free = new Uint8Array(columns * rows).fill(1);
  const reach = body.radius + MARGIN;
  const piece: Cells = { left: 0, right: 0, top: 0, bottom: 0 };
  const from = { x: 0, z: 0 };
  const to = { x: 0, z: 0 };
  for (piece.top = 0; piece.top < rows; piece.top += PIECE) {
    piece.bottom = Math.min(rows, piece.top + PIECE) - 1;
    from.z = middleOf(originZ, piece.top);
    to.z = middleOf(originZ, piece.bottom);
    for (piece.left = 0; piece.left < columns; piece.left += PIECE) {
      piece.right = Math.min(columns, piece.left + PIECE) - 1;
      from.x = middleOf(originX, piece.left);
      to.x = middleOf(originX, piece.right);
      // A cell more than the reach, so that no rounding leaves out a box at the very edge of it.
      const count = near.find(from, to, reach + CELL);
      for (let at = 0; at < count; at += 1) {
        const box = boxes[near.found[at] ?? 0];
        if (box && level(body, FLOOR, box)) closeAbout(free, frame, box, reach, piece);
      }
    }
  }
  for (let cell = 0; cell < free.length; cell += 1) {
    const x = middleOf(originX, cell % columns);
    const z = middleOf(originZ, Math.floor(cell / columns));
    if (burnsOn(fires, x, z, x, z)) free[cell] = 0;
  }
  return free;
}

/** Whether the straight line between the two places comes into a fire, or within `MARGIN` of it. */
export function burnsOn(
  fires: readonly Fire[],
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
): boolean {
  const wayX = toX - fromX;
  const wayZ = toZ - fromZ;
  const length = wayX * wayX + wayZ * wayZ;
  for (const { x, z, radius } of fires) {
    const along = length > 0 ? ((x - fromX) * wayX + (z - fromZ) * wayZ) / length : 0;
    const share = Math.max(0, Math.min(1, along));
    const dx = fromX + wayX * share - x;
    const dz = fromZ + wayZ * share - z;
    if (dx * dx + dz * dz < (radius + MARGIN) * (radius + MARGIN)) return true;
  }
  return false;
}

/** `PathQuery.untilFire`, for these fires. It keeps `MARGIN` from each, as a way does. */
export function untilFire(
  fires: readonly Fire[],
  from: Waypoint,
  to: Waypoint,
  hit: SweepHit,
): number {
  const wayX = to.x - from.x;
  const wayZ = to.z - from.z;
  const length = Math.sqrt(wayX * wayX + wayZ * wayZ);
  if (length === 0) return 1;
  let free = 1;
  for (const { x, z, radius } of fires) {
    const room = radius + MARGIN;
    const dx = x - from.x;
    const dz = z - from.z;
    const along = (dx * wayX + dz * wayZ) / length;
    // Already past its middle: the way leads out of it, or away.
    if (along <= 0) continue;
    const inside = room * room - (dx * dx + dz * dz - along * along);
    if (inside <= 0) continue;
    const at = Math.max(0, along - Math.sqrt(inside)) / length;
    if (at >= free) continue;
    free = at;
    const outX = from.x + wayX * at - x;
    const outZ = from.z + wayZ * at - z;
    const long = Math.sqrt(outX * outX + outZ * outZ) || 1;
    hit.normalX = outX / long;
    hit.normalZ = outZ / long;
  }
  return free;
}

/**
 * For each cell, which connected part of the floor it is in, and -1 for a closed one. Two cells of
 * one part have a way between them. A step across needs both cells beside it, so parts that touch
 * only at a corner stay two.
 */
export function partsOf({ columns, rows }: Frame, free: Uint8Array): Int32Array {
  const parts = new Int32Array(columns * rows).fill(-1);
  const open = new Int32Array(columns * rows);
  let part = 0;
  let count = 0;
  const reach = (cell: number): void => {
    if (free[cell] !== 1 || parts[cell] !== -1) return;
    parts[cell] = part;
    open[count] = cell;
    count += 1;
  };
  for (let first = 0; first < parts.length; first += 1) {
    if (free[first] !== 1 || parts[first] !== -1) continue;
    reach(first);
    while (count > 0) {
      count -= 1;
      const cell = open[count] ?? 0;
      const column = cell % columns;
      if (column > 0) reach(cell - 1);
      if (column < columns - 1) reach(cell + 1);
      if (cell >= columns) reach(cell - columns);
      if (cell + columns < parts.length) reach(cell + columns);
    }
    part += 1;
  }
  return parts;
}

/** How many cells each part holds, by its number. */
export function sizesOf(parts: Int32Array): readonly number[] {
  const sizes: number[] = [];
  for (const part of parts) {
    if (part >= 0) sizes[part] = (sizes[part] ?? 0) + 1;
  }
  return sizes;
}

/**
 * 1 for each part that is a pocket: a body can leave it, though no step of the grid does. So from
 * one of its cells `leads` to a cell of a larger part, at most `near` cells to each side.
 */
export function pocketsOf(
  { columns, rows }: Frame,
  parts: Int32Array,
  sizes: readonly number[],
  near: number,
  leads: (from: number, to: number) => boolean,
): Uint8Array {
  const pockets = new Uint8Array(sizes.length);
  const largest = Math.max(0, ...sizes);
  /** Whether the body gets from the cell, of a part of this size, into a larger part. */
  const leaves = (cell: number, size: number): boolean => {
    const column = cell % columns;
    const row = (cell - column) / columns;
    for (let z = Math.max(0, row - near); z <= Math.min(rows - 1, row + near); z += 1) {
      for (let x = Math.max(0, column - near); x <= Math.min(columns - 1, column + near); x += 1) {
        const other = z * columns + x;
        const beside = parts[other] ?? -1;
        if ((sizes[beside] ?? 0) > size && leads(cell, other)) return true;
      }
    }
    return false;
  };
  for (let cell = 0; cell < parts.length; cell += 1) {
    const part = parts[cell] ?? -1;
    const size = sizes[part] ?? largest;
    // Nothing is larger than the largest, so its cells need no look.
    if (size === largest || pockets[part] === 1) continue;
    if (leaves(cell, size)) pockets[part] = 1;
  }
  return pockets;
}
