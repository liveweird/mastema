// The grid as it was before it held more than one height: the frame, the connected parts and the
// pockets of one floor. The measure of the paths is made of them (docs/milestones/m4.md, slice 10), so
// they are copies and not imports: a change of the grid must not change the measure.
import type { Body, Box } from '../../src';
import type { Fire } from '../../src/fires';
import { CELL, MARGIN } from '../../src/paths/grid';
import { level } from '../../src/sweep';

/** Where the cells lie. A cell's number is its row, along z, times `columns`, plus its column. */
export interface Frame {
  readonly originX: number;
  readonly originZ: number;
  readonly columns: number;
  readonly rows: number;
}

const FLOOR = { x: 0, y: 0, z: 0 };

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
  const widest = Math.max(0, ...bodies.map(({ radius }) => radius));
  for (const { x, z, radius, edge } of fires) {
    const reach = Math.max(radius, widest + edge);
    minX = Math.min(minX, x - reach);
    minZ = Math.min(minZ, z - reach);
    maxX = Math.max(maxX, x + reach);
    maxZ = Math.max(maxZ, z + reach);
  }
  if (minX > maxX || bodies.length === 0) return { originX: 0, originZ: 0, columns: 0, rows: 0 };
  const around = widest + MARGIN + CELL;
  const originX = Math.floor((minX - around) / CELL) * CELL;
  const originZ = Math.floor((minZ - around) / CELL) * CELL;
  return {
    originX,
    originZ,
    columns: Math.ceil((maxX + around - originX) / CELL),
    rows: Math.ceil((maxZ + around - originZ) / CELL),
  };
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
