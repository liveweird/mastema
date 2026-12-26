// The heights at which a body can stand above the middle of each cell (decision 27 of
// docs/milestones/m4.md). A cell at one of them is a node of the grid. Most cells have one node, and
// only a floor over a floor has more, so nothing is paid for where there is none. Worked out from the
// boxes of the setup, as the grid is, and the same for bodies of every size.
import { moreThanStep, TOUCH } from '../sweep';
import type { Box } from '../world-query';
import { CELL, type Frame, middleOf } from './grid';
import { ACROSS, DOWN, FORWARD } from './steps';

const FORWARD_BITS = FORWARD.reduce((bits, step) => bits | (1 << step), 0);

/**
 * The nodes of a grid. The lowest of each cell has the cell's number, and the others follow, so that
 * in a place of one floor a node is a cell.
 */
export interface Layers {
  readonly columns: number;
  readonly rows: number;
  readonly count: number;
  /** The height of the feet at each node, in metres. */
  readonly y: Float64Array;
  /** The next node up in the same cell, or -1. */
  readonly above: Int32Array;
  /** The cell of each node: its row times `columns`, plus its column. */
  readonly column: Int32Array;
  /**
   * 1 where the whole square of the cell holds a body up alike: by the ground at the height of the
   * node, or by nothing at all for a node that is bare.
   */
  readonly level: Uint8Array;
  /** 1 for a node over nothing at all, which is taken for a floor at 0. */
  readonly bare: Uint8Array;
  /** 1 for a node on top of something: a box of its cell has a top below it. */
  readonly raised: Uint8Array;
  /**
   * Bit `n` for a forward step `n` to a node that the same box holds up as this one: that box lies
   * under the whole of the step. For a bare node, to one that has nothing under it either.
   */
  readonly firm: Uint8Array;
}

/** A floor at 0 under every cell, and nothing else. */
export function flatLayers(columns: number, rows: number): Layers {
  const count = columns * rows;
  return {
    columns,
    rows,
    count,
    y: new Float64Array(count),
    above: new Int32Array(count).fill(-1),
    column: Int32Array.from({ length: count }, (_, cell) => cell),
    level: new Uint8Array(count).fill(1),
    bare: new Uint8Array(count),
    raised: new Uint8Array(count),
    firm: new Uint8Array(count).fill(FORWARD_BITS),
  };
}

/**
 * The highest node of the cell that a step up from `y` reaches, or its lowest if none is within it.
 */
export function reached({ y: heights, above }: Layers, cell: number, y: number): number {
  let node = cell;
  for (let up = above[node] ?? -1; up >= 0; up = above[up] ?? -1) {
    if (moreThanStep(heights[up] ?? 0, y)) break;
    node = up;
  }
  return node;
}

/** The node of the cell at the height `y`, or -1. */
export function nodeAt({ y: heights, above }: Layers, cell: number, y: number): number {
  for (let node = cell; node >= 0; node = above[node] ?? -1) {
    if (Math.abs((heights[node] ?? 0) - y) <= TOUCH) return node;
  }
  return -1;
}

/** The first and last index of the cells along one axis whose middle lies from `min` to `max`. */
const middles = (origin: number, count: number, min: number, max: number) => ({
  first: Math.max(0, Math.ceil((min - TOUCH - origin) / CELL - 0.5)),
  last: Math.min(count - 1, Math.floor((max + TOUCH - origin) / CELL - 0.5)),
});

/** Calls `visit` for every cell whose middle lies over the box, its border counted. */
function under(
  { originX, originZ, columns, rows }: Frame,
  { centre, size }: Box,
  visit: (cell: number) => void,
): void {
  const across = middles(originX, columns, centre.x - size.x / 2, centre.x + size.x / 2);
  const down = middles(originZ, rows, centre.z - size.z / 2, centre.z + size.z / 2);
  for (let row = down.first; row <= down.last; row += 1) {
    for (let column = across.first; column <= across.last; column += 1)
      visit(row * columns + column);
  }
}

/**
 * The tops over the middle of each cell that one can stand on: those with no other top within a step
 * above them, the lowest first. From a lower one the movement would go up at once. `floor` is the
 * lowest top of the cell, stood on or not.
 */
function standing(
  frame: Frame,
  boxes: readonly Box[],
): (cell: number) => { heights: Float64Array; floor: number } {
  const cells = frame.columns * frame.rows;
  const starts = new Int32Array(cells + 1);
  for (const box of boxes) {
    under(frame, box, (cell) => {
      starts[cell + 1] = (starts[cell + 1] ?? 0) + 1;
    });
  }
  for (let cell = 1; cell <= cells; cell += 1) {
    starts[cell] = (starts[cell] ?? 0) + (starts[cell - 1] ?? 0);
  }
  const tops = new Float64Array(starts[cells] ?? 0);
  const filled = starts.slice(0, cells);
  for (const box of boxes) {
    const top = box.centre.y + box.size.y / 2;
    under(frame, box, (cell) => {
      const next = filled[cell] ?? 0;
      tops[next] = top;
      filled[cell] = next + 1;
    });
  }
  return (cell) => {
    const own = tops.subarray(starts[cell] ?? 0, starts[cell + 1] ?? 0).sort();
    const floor = own[0] ?? Infinity;
    let kept = 0;
    for (let at = 0; at < own.length; at += 1) {
      const top = own[at] ?? 0;
      const next = own[at + 1];
      if (next === undefined || moreThanStep(next, top)) {
        own[kept] = top;
        kept += 1;
      }
    }
    return { heights: own.subarray(0, kept), floor };
  };
}

/**
 * Writes `level`. A node on ground needs one box of its height that holds its whole square, and no
 * box with a top within a step above it anywhere in the square. A bare one needs no box that could
 * be underfoot in the square. Where boxes only hold a square between them, it counts as not level,
 * which costs a closer look and changes no answer.
 */
function markLevel(frame: Frame, boxes: readonly Box[], layers: Layers): void {
  const { originX, originZ, columns, rows } = frame;
  const { y, above, level, bare } = layers;
  const held = new Uint8Array(layers.count);
  const spoiled = new Uint8Array(layers.count);
  for (const { centre, size } of boxes) {
    const top = centre.y + size.y / 2;
    const minX = centre.x - size.x / 2 - TOUCH;
    const maxX = centre.x + size.x / 2 + TOUCH;
    const minZ = centre.z - size.z / 2 - TOUCH;
    const maxZ = centre.z + size.z / 2 + TOUCH;
    const left = Math.max(0, Math.floor((minX - originX) / CELL));
    const right = Math.min(columns - 1, Math.floor((maxX - originX) / CELL));
    const last = Math.min(rows - 1, Math.floor((maxZ - originZ) / CELL));
    for (let row = Math.max(0, Math.floor((minZ - originZ) / CELL)); row <= last; row += 1) {
      const z = middleOf(originZ, row);
      for (let column = left; column <= right; column += 1) {
        const x = middleOf(originX, column);
        const holds =
          minX <= x - CELL / 2 &&
          maxX >= x + CELL / 2 &&
          minZ <= z - CELL / 2 &&
          maxZ >= z + CELL / 2;
        for (let node = row * columns + column; node >= 0; node = above[node] ?? -1) {
          const own = y[node] ?? 0;
          if (moreThanStep(top, own)) continue;
          if (bare[node] === 1 || top > own + TOUCH) spoiled[node] = 1;
          else if (holds && top >= own - TOUCH) held[node] = 1;
        }
      }
    }
  }
  for (let node = 0; node < layers.count; node += 1) {
    level[node] = spoiled[node] !== 1 && (bare[node] === 1 || held[node] === 1) ? 1 : 0;
  }
}

/** Writes `firm`, box by box: over the cells whose middles the box holds, and their neighbours. */
function markFirm(frame: Frame, boxes: readonly Box[], layers: Layers): void {
  const { columns } = frame;
  const { level, bare, firm } = layers;
  for (const { centre, size } of boxes) {
    const top = centre.y + size.y / 2;
    const across = middles(frame.originX, columns, centre.x - size.x / 2, centre.x + size.x / 2);
    const down = middles(frame.originZ, frame.rows, centre.z - size.z / 2, centre.z + size.z / 2);
    for (let row = down.first; row <= down.last; row += 1) {
      for (let column = across.first; column <= across.last; column += 1) {
        const node = nodeAt(layers, row * columns + column, top);
        if (node < 0 || bare[node] === 1) continue;
        for (const step of FORWARD) {
          const x = column + ACROSS[step];
          const z = row + DOWN[step];
          if (x < across.first || x > across.last || z > down.last) continue;
          firm[node] = (firm[node] ?? 0) | (1 << step);
        }
      }
    }
  }
  for (let node = 0; node < frame.columns * frame.rows; node += 1) {
    if (bare[node] !== 1 || level[node] !== 1) continue;
    for (const step of FORWARD) {
      const x = (node % columns) + ACROSS[step];
      const z = Math.floor(node / columns) + DOWN[step];
      const other = z * columns + x;
      if (x < 0 || x >= columns || z >= frame.rows) continue;
      if (bare[other] === 1 && level[other] === 1) firm[node] = (firm[node] ?? 0) | (1 << step);
    }
  }
}

/** The nodes of the frame over these boxes. */
export function layersOf(frame: Frame, boxes: readonly Box[]): Layers {
  const { columns, rows } = frame;
  const cells = columns * rows;
  const standingOn = standing(frame, boxes);
  /** The nodes above the lowest of their cell: their cells and heights, cell by cell. */
  const extraCells: number[] = [];
  const extraHeights: number[] = [];
  const lowest = new Float64Array(cells);
  const bareCells = new Uint8Array(cells);
  const floors = new Float64Array(cells);
  for (let cell = 0; cell < cells; cell += 1) {
    const { heights, floor } = standingOn(cell);
    floors[cell] = floor;
    // With nothing at 0 or below, a body there is over nothing: a floor is taken to be there.
    const bare = moreThanStep(floor, 0);
    bareCells[cell] = bare ? 1 : 0;
    lowest[cell] = bare ? 0 : (heights[0] ?? 0);
    for (let at = bare ? 0 : 1; at < heights.length; at += 1) {
      extraCells.push(cell);
      extraHeights.push(heights[at] ?? 0);
    }
  }

  const count = cells + extraCells.length;
  const layers: Layers = {
    columns,
    rows,
    count,
    y: new Float64Array(count),
    above: new Int32Array(count).fill(-1),
    column: new Int32Array(count),
    level: new Uint8Array(count),
    bare: new Uint8Array(count),
    raised: new Uint8Array(count),
    firm: new Uint8Array(count),
  };
  const { y, above, column, bare, raised } = layers;
  y.set(lowest);
  bare.set(bareCells);
  for (let cell = 0; cell < cells; cell += 1) column[cell] = cell;
  let below = -1;
  for (const [at, cell] of extraCells.entries()) {
    const node = cells + at;
    y[node] = extraHeights[at] ?? 0;
    column[node] = cell;
    above[below >= 0 && column[below] === cell ? below : cell] = node;
    below = node;
  }
  for (let node = 0; node < count; node += 1) {
    raised[node] = (y[node] ?? 0) > (floors[column[node] ?? 0] ?? 0) + TOUCH ? 1 : 0;
  }
  markLevel(frame, boxes, layers);
  markFirm(frame, boxes, layers);
  return layers;
}
