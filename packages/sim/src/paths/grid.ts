// The floor as cells, and which of them a body of one size can stand in (ADR 0008). The grid is
// worked out from the boxes of the setup, so it is no state of a run.
import { level } from '../sweep';
import type { Body, Box } from '../world-query';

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

/**
 * The cells that hold every box in the way of any of the bodies, with a ring of free cells around
 * them. So a way round the outermost box lies in the grid too. With nothing in the way there is no
 * cell: every way is straight.
 */
export function frameOf(boxes: readonly Box[], bodies: readonly Body[]): Frame {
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
  if (minX > maxX) return { originX: 0, originZ: 0, columns: 0, rows: 0 };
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

/**
 * One byte for each cell: 1 where the body can stand, which is where no box in its way comes nearer
 * to the middle of the cell than its radius and `MARGIN`.
 */
export function freeCells(frame: Frame, boxes: readonly Box[], body: Body): Uint8Array {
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
