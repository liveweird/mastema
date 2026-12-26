// The heights at which a body can stand above the middle of each cell (decision 27 of
// docs/milestones/m4.md). A cell at one of them is a node of the grid. Most cells have one node, and
// only a floor over a floor has more, so nothing is paid for where there is none. Worked out from the
// boxes of the setup, as the grid is, and the same for bodies of every size.
import { moreThanStep, TOUCH } from '../sweep';
import type { Box } from '../world-query';
import { CELL, type Frame, MARGIN, middleOf } from './grid';
import { FORWARD } from './steps';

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
  /**
   * 1 for a node within `MARGIN` of a drop: somewhere so near its middle the ground is more than a
   * step below it. No body is free there, so that one who passes it within a few centimetres still
   * has ground under its middle. A bare node is none: it is over a drop already.
   */
  readonly brink: Uint8Array;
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
    brink: new Uint8Array(count),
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

/** The tops over the middle of each cell: those of cell `n` are from `starts[n]` to `starts[n + 1]`. */
function topsOf(frame: Frame, boxes: readonly Box[]): { starts: Int32Array; tops: Float64Array } {
  const { originX, originZ, columns, rows } = frame;
  const cells = columns * rows;
  const starts = new Int32Array(cells + 1);
  // Counted first, and then written where each cell's begin.
  const spans = boxes.map(({ centre, size }) => ({
    top: centre.y + size.y / 2,
    across: middles(originX, columns, centre.x - size.x / 2, centre.x + size.x / 2),
    down: middles(originZ, rows, centre.z - size.z / 2, centre.z + size.z / 2),
  }));
  for (const { across, down } of spans) {
    for (let row = down.first; row <= down.last; row += 1) {
      const end = row * columns + across.last;
      for (let cell = row * columns + across.first; cell <= end; cell += 1) {
        starts[cell + 1] = (starts[cell + 1] ?? 0) + 1;
      }
    }
  }
  for (let cell = 1; cell <= cells; cell += 1) {
    starts[cell] = (starts[cell] ?? 0) + (starts[cell - 1] ?? 0);
  }
  const tops = new Float64Array(starts[cells] ?? 0);
  const filled = starts.slice(0, cells);
  for (const { top, across, down } of spans) {
    for (let row = down.first; row <= down.last; row += 1) {
      const end = row * columns + across.last;
      for (let cell = row * columns + across.first; cell <= end; cell += 1) {
        const next = filled[cell] ?? 0;
        tops[next] = top;
        filled[cell] = next + 1;
      }
    }
  }
  return { starts, tops };
}

/** Sorts the few tops of one cell, the lowest first, where they stand. */
function sort(tops: Float64Array, from: number, to: number): void {
  for (let at = from + 1; at < to; at += 1) {
    const top = tops[at] ?? 0;
    let place = at;
    for (; place > from && (tops[place - 1] ?? 0) > top; place -= 1) {
      tops[place] = tops[place - 1] ?? 0;
    }
    tops[place] = top;
  }
}

/** The first of the indices from `first` to `last` that holds, or `last` + 1. */
function firstOf(first: number, last: number, holds: (index: number) => boolean): number {
  let index = first;
  while (index <= last && !holds(index)) index += 1;
  return index;
}

/**
 * A bit for each corner of the square of `MARGIN` about x, z that lies over the footprint. A box is
 * upright and square to the axes, so where no drop comes to a corner, none comes into the square but
 * a slit narrower than it.
 */
function cornersOver(
  x: number,
  z: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): number {
  const west = x - MARGIN >= minX && x - MARGIN <= maxX;
  const east = x + MARGIN >= minX && x + MARGIN <= maxX;
  const north = z - MARGIN >= minZ && z - MARGIN <= maxZ;
  const south = z + MARGIN >= minZ && z + MARGIN <= maxZ;
  return (
    (north ? (west ? 1 : 0) | (east ? 2 : 0) : 0) | (south ? (west ? 4 : 0) | (east ? 8 : 0) : 0)
  );
}

/**
 * Writes `level` and `brink`. A node on ground needs one box of its height that holds its whole square, and no
 * box with a top within a step above it anywhere in the square. A bare one needs no box that could
 * be underfoot in the square. Where boxes only hold a square between them, it counts as not level,
 * which costs a closer look and changes no answer.
 */
function markLevel(frame: Frame, boxes: readonly Box[], layers: Layers): void {
  const { originX, originZ, columns, rows } = frame;
  const { y, above, level, bare, brink } = layers;
  const held = new Uint8Array(layers.count);
  const spoiled = new Uint8Array(layers.count);
  /** For each node, the corners about it that have ground no more than a step below it. */
  const covered = new Uint8Array(layers.count);
  for (const { centre, size } of boxes) {
    const top = centre.y + size.y / 2;
    const minX = centre.x - size.x / 2 - TOUCH;
    const maxX = centre.x + size.x / 2 + TOUCH;
    const minZ = centre.z - size.z / 2 - TOUCH;
    const maxZ = centre.z + size.z / 2 + TOUCH;
    const left = Math.max(0, Math.floor((minX - originX) / CELL));
    const right = Math.min(columns - 1, Math.floor((maxX - originX) / CELL));
    const first = Math.max(0, Math.floor((minZ - originZ) / CELL));
    const last = Math.min(rows - 1, Math.floor((maxZ - originZ) / CELL));
    // The squares that the box holds whole are those of one run of columns and one of rows.
    const holdsFrom = firstOf(left, right, (c) => minX <= middleOf(originX, c) - CELL / 2);
    const holdsTo =
      firstOf(holdsFrom, right, (c) => !(maxX >= middleOf(originX, c) + CELL / 2)) - 1;
    for (let row = first; row <= last; row += 1) {
      const z = middleOf(originZ, row);
      const holdsRow = minZ <= z - CELL / 2 && maxZ >= z + CELL / 2;
      for (let column = left; column <= right; column += 1) {
        const holds = holdsRow && column >= holdsFrom && column <= holdsTo;
        // A box that holds the whole square has all the corners in it: most cells ask no more.
        const corners = holds
          ? ALL_CORNERS
          : cornersOver(middleOf(originX, column), z, minX, maxX, minZ, maxZ);
        for (let node = row * columns + column; node >= 0; node = above[node] ?? -1) {
          const own = y[node] ?? 0;
          if (!moreThanStep(own, top)) covered[node] = (covered[node] ?? 0) | corners;
          if (moreThanStep(top, own)) continue;
          if (bare[node] === 1 || top > own + TOUCH) spoiled[node] = 1;
          else if (holds && top >= own - TOUCH) held[node] = 1;
        }
      }
    }
  }
  for (let node = 0; node < layers.count; node += 1) {
    level[node] = spoiled[node] !== 1 && (bare[node] === 1 || held[node] === 1) ? 1 : 0;
    brink[node] = bare[node] !== 1 && covered[node] !== ALL_CORNERS ? 1 : 0;
  }
}

const ALL_CORNERS = 15;

/** The bits of the forward steps that stay within the columns and rows about them. */
const EAST = 1 << 4;
const SOUTH_WEST = 1 << 5;
const SOUTH = 1 << 6;
const SOUTH_EAST = 1 << 7;

/**
 * The bits of the forward steps from a cell to those of its neighbours that have a node at the height
 * `top`, of the ones that a box holds: `east` of it, `south` of it and `west` and south.
 */
function firmSteps(
  layers: Layers,
  cell: number,
  top: number,
  east: boolean,
  south: boolean,
  west: boolean,
): number {
  const { columns } = layers;
  // A higher node, such as a tread that stands on the box, is not held by it: that step is walked.
  let bits = east && nodeAt(layers, cell + 1, top) >= 0 ? EAST : 0;
  if (!south) return bits;
  const below = cell + columns;
  if (nodeAt(layers, below, top) >= 0) bits |= SOUTH;
  if (west && nodeAt(layers, below - 1, top) >= 0) bits |= SOUTH_WEST;
  if (east && nodeAt(layers, below + 1, top) >= 0) bits |= SOUTH_EAST;
  return bits;
}

/** Writes `firm`, box by box: over the cells whose middles the box holds, and their neighbours. */
function markFirm(frame: Frame, boxes: readonly Box[], layers: Layers): void {
  const { originX, originZ, columns, rows } = frame;
  const { bare, firm } = layers;
  for (const { centre, size } of boxes) {
    const top = centre.y + size.y / 2;
    const across = middles(originX, columns, centre.x - size.x / 2, centre.x + size.x / 2);
    const down = middles(originZ, rows, centre.z - size.z / 2, centre.z + size.z / 2);
    for (let row = down.first; row <= down.last; row += 1) {
      const south = row < down.last;
      for (let column = across.first; column <= across.last; column += 1) {
        const cell = row * columns + column;
        const node = nodeAt(layers, cell, top);
        if (node < 0 || bare[node] === 1) continue;
        const east = column < across.last;
        const bits = firmSteps(layers, cell, top, east, south, column > across.first);
        firm[node] = (firm[node] ?? 0) | bits;
      }
    }
  }
  markBareFirm(layers);
}

/** Writes `firm` for two nodes that have nothing under either. */
function markBareFirm({ columns, rows, bare, level, firm }: Layers): void {
  const nothing = new Uint8Array(columns * rows);
  for (let node = 0; node < nothing.length; node += 1) {
    nothing[node] = bare[node] === 1 && level[node] === 1 ? 1 : 0;
  }
  for (let row = 0; row < rows; row += 1) {
    const south = row < rows - 1;
    for (let column = 0; column < columns; column += 1) {
      const node = row * columns + column;
      if (nothing[node] !== 1) continue;
      const east = column < columns - 1;
      let bits = east && nothing[node + 1] === 1 ? EAST : 0;
      if (south) {
        if (nothing[node + columns] === 1) bits |= SOUTH;
        if (column > 0 && nothing[node + columns - 1] === 1) bits |= SOUTH_WEST;
        if (east && nothing[node + columns + 1] === 1) bits |= SOUTH_EAST;
      }
      firm[node] = (firm[node] ?? 0) | bits;
    }
  }
}

/** The nodes of the frame over these boxes. */
export function layersOf(frame: Frame, boxes: readonly Box[]): Layers {
  const { columns, rows } = frame;
  const cells = columns * rows;
  const { starts, tops } = topsOf(frame, boxes);
  /** The nodes above the lowest of their cell: their cells and heights, cell by cell. */
  const extraCells: number[] = [];
  const extraHeights: number[] = [];
  const lowest = new Float64Array(cells);
  const bareCells = new Uint8Array(cells);
  const floors = new Float64Array(cells);
  for (let cell = 0; cell < cells; cell += 1) {
    const from = starts[cell] ?? 0;
    const to = starts[cell + 1] ?? 0;
    if (to - from > 1) sort(tops, from, to);
    /** The lowest top of the cell, stood on or not. */
    const floor = from < to ? (tops[from] ?? 0) : Infinity;
    floors[cell] = floor;
    // With nothing at 0 or below, a body there is over nothing: a floor is taken to be there.
    const bare = moreThanStep(floor, 0);
    bareCells[cell] = bare ? 1 : 0;
    // One stands on the tops with no other within a step above them: from a lower one the movement
    // would go up at once. The first of those is the cell's own node, but in a bare cell.
    let own = !bare;
    for (let at = from; at < to; at += 1) {
      const top = tops[at] ?? 0;
      if (at + 1 < to && !moreThanStep(tops[at + 1] ?? 0, top)) continue;
      if (own) lowest[cell] = top;
      else {
        extraCells.push(cell);
        extraHeights.push(top);
      }
      own = false;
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
    brink: new Uint8Array(count),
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
