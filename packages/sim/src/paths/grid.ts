// The floors as cells, and which of them a body of one size can stand in (ADR 0008). The grid is
// worked out from the boxes of the setup, so it is no state of a run.
import { createNear, type Near } from '../near';
import { withinStep } from '../footing';
import { level, moreThanStep } from '../sweep';
import { type Fire, reachesHeight, reachOf, roundOf } from '../fires';
import type { Body, Box, Point, SweepHit } from '../world-query';
import { flatLayers, type Layers } from './layers';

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

/** The cells to a side of the piece of the floor that the near grid is asked about at once: 2 m. */
const PIECE = 8;

/**
 * The cells that hold every fire and every box whose top is more than a step from the floor at 0, be
 * it in the way or a floor of its own, with a ring of free cells around them. So a way round the
 * outermost box lies in the grid too. In a place with no such thing there is no cell: every way is
 * straight.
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
    const { centre, size } = box;
    // A box that is in no body's way is one too when it is a floor of its own, above or below.
    if (withinStep(centre.y + size.y / 2, 0)) continue;
    minX = Math.min(minX, centre.x - size.x / 2);
    minZ = Math.min(minZ, centre.z - size.z / 2);
    maxX = Math.max(maxX, centre.x + size.x / 2);
    maxZ = Math.max(maxZ, centre.z + size.z / 2);
  }
  const widest = Math.max(0, ...bodies.map(({ radius }) => radius));
  for (const fire of fires) {
    const { x, z } = fire;
    const reach = reachOf(fire, widest);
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

/** The place along one axis of the middle of a column or a row. */
export const middleOf = (origin: number, index: number): number => origin + (index + 0.5) * CELL;

/** The columns from `left` to `right` of the rows from `top` to `bottom`, both ends counted. */
interface Cells {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Scratch space for the feet of a body at a node. */
const feet = { x: 0, y: 0, z: 0 };

/** Closes each node of each of the cells whose middle comes nearer to the box than `reach`. */
function closeAbout(
  free: Uint8Array,
  { originX, originZ, columns }: Frame,
  { y, above }: Layers,
  body: Body,
  box: Box,
  reach: number,
  cells: Cells,
): void {
  const { centre, size } = box;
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
      if (dx * dx + dz * dz >= reach * reach) continue;
      for (let node = row * columns + column; node >= 0; node = above[node] ?? -1) {
        feet.y = y[node] ?? 0;
        if (level(body, feet, box)) free[node] = 0;
      }
    }
  }
}

/**
 * One byte for each node: 1 where the body can stand, which is where no box in its way at that height
 * comes nearer to the middle of the cell than its radius and `MARGIN`, no drop nearer than `MARGIN`
 * (`Layers.brink`), and no fire burns it there. It takes
 * the floor piece by piece and looks at the boxes that `near`, the grid of the same boxes, finds
 * about each. Without `layers` there is one floor, at 0.
 */
export function freeCells(
  frame: Frame,
  boxes: readonly Box[],
  body: Body,
  fires: readonly Fire[] = [],
  near: Near = createNear(boxes),
  layers: Layers = flatLayers(frame.columns, frame.rows),
): Uint8Array {
  const { originX, originZ, columns, rows } = frame;
  const free = new Uint8Array(layers.count);
  // Nobody stands at the brink of a drop, whatever its size.
  for (let node = 0; node < free.length; node += 1) free[node] = layers.brink[node] === 1 ? 0 : 1;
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
        if (box) closeAbout(free, frame, layers, body, box, reach, piece);
      }
    }
  }
  for (const fire of fires) closeBurning(free, frame, layers, body, fire);
  return free;
}

/** Closes each node at which the fire burns a body of this size that stands in its middle. */
function closeBurning(
  free: Uint8Array,
  { originX, originZ, columns, rows }: Frame,
  { y, above }: Layers,
  body: Body,
  fire: Fire,
): void {
  const { x, y: flame, z, radius } = fire;
  const reach = reachOf(fire, body.radius) + MARGIN;
  const left = Math.max(0, Math.floor((x - reach - originX) / CELL));
  const right = Math.min(columns - 1, Math.floor((x + reach - originX) / CELL));
  const top = Math.max(0, Math.floor((z - reach - originZ) / CELL));
  const bottom = Math.min(rows - 1, Math.floor((z + reach - originZ) / CELL));
  for (let row = top; row <= bottom; row += 1) {
    const dz = middleOf(originZ, row) - z;
    for (let column = left; column <= right; column += 1) {
      const dx = middleOf(originX, column) - x;
      if (dx * dx + dz * dz >= reach * reach) continue;
      for (let node = row * columns + column; node >= 0; node = above[node] ?? -1) {
        if (reachesHeight(flame, radius, y[node] ?? 0, body.height)) free[node] = 0;
      }
    }
  }
}

/**
 * Whether the straight line between the two places comes into a fire, or within `MARGIN` of it, for
 * a body of this size that goes along it with its feet at `feet`.
 */
export function burnsOn(
  fires: readonly Fire[],
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  feet: number,
  { radius: body, height }: Body,
): boolean {
  const wayX = toX - fromX;
  const wayZ = toZ - fromZ;
  const length = wayX * wayX + wayZ * wayZ;
  for (const fire of fires) {
    const { x, y, z, radius } = fire;
    if (!reachesHeight(y, radius, feet, height)) continue;
    const room = roundOf(fire, body) + MARGIN;
    const along = length > 0 ? ((x - fromX) * wayX + (z - fromZ) * wayZ) / length : 0;
    const share = Math.max(0, Math.min(1, along));
    const dx = fromX + wayX * share - x;
    const dz = fromZ + wayZ * share - z;
    if (dx * dx + dz * dz < room * room) return true;
  }
  return false;
}

/**
 * `PathQuery.untilFire`, for these fires and a body of this size with its feet at `feet`. It keeps
 * `MARGIN` from each, as a way does.
 */
export function untilFire(
  fires: readonly Fire[],
  from: Pick<Point, 'x' | 'z'>,
  to: Pick<Point, 'x' | 'z'>,
  hit: SweepHit,
  feet: number,
  { radius: body, height }: Body,
): number {
  const wayX = to.x - from.x;
  const wayZ = to.z - from.z;
  const length = Math.sqrt(wayX * wayX + wayZ * wayZ);
  if (length === 0) return 1;
  let free = 1;
  for (const fire of fires) {
    const { x, y, z, radius } = fire;
    if (!reachesHeight(y, radius, feet, height)) continue;
    const room = roundOf(fire, body) + MARGIN;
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
 * For each node, which connected part of the grid it is in, and -1 for a closed one. Two nodes of one
 * part have a way between them. A step across needs both cells beside it, so the steps along x and z
 * say which parts there are.
 */
export function partsOf(layers: Layers, free: Uint8Array, links: Uint8Array): Int32Array {
  const { columns, column, y, above } = layers;
  const parts = new Int32Array(layers.count).fill(-1);
  const open = new Int32Array(layers.count);
  let part = 0;
  // North, west, east and south: the bit of each, and how far it is to its cell.
  const bit = Int32Array.of(1 << 1, 1 << 3, 1 << 4, 1 << 6);
  const away = Int32Array.of(-columns, -1, 1, columns);
  for (let first = 0; first < parts.length; first += 1) {
    if (free[first] !== 1 || parts[first] !== -1) continue;
    parts[first] = part;
    open[0] = first;
    let count = 1;
    while (count > 0) {
      count -= 1;
      const node = open[count] ?? 0;
      const bits = links[node] ?? 0;
      const cell = column[node] ?? 0;
      for (let side = 0; side < 4; side += 1) {
        if ((bits & (bit[side] ?? 0)) === 0) continue;
        let next = cell + (away[side] ?? 0);
        // The node of that cell that a step up comes to.
        for (let up = above[next] ?? -1; up >= 0; up = above[up] ?? -1) {
          if (moreThanStep(y[up] ?? 0, y[node] ?? 0)) break;
          next = up;
        }
        if (free[next] !== 1 || parts[next] !== -1) continue;
        parts[next] = part;
        open[count] = next;
        count += 1;
      }
    }
    part += 1;
  }
  return parts;
}

/**
 * The part that is the open floor, on which people walk: the one with the most nodes that are on
 * ground and on top of nothing else, so neither the space outside the rooms, which is over nothing,
 * nor the tops of things count. Of parts with as many, the largest. -1 where there is none.
 */
export function openFloorOf(
  { bare, raised }: Layers,
  parts: Int32Array,
  sizes: readonly number[],
): number {
  const floor = new Int32Array(sizes.length);
  for (let node = 0; node < parts.length; node += 1) {
    const part = parts[node] ?? -1;
    if (part >= 0 && bare[node] !== 1 && raised[node] !== 1) floor[part] = (floor[part] ?? 0) + 1;
  }
  let open = -1;
  let most = -1;
  for (const [part, size] of sizes.entries()) {
    const own = floor[part] ?? 0;
    if (own > most || (own === most && size > (sizes[open] ?? 0))) {
      open = part;
      most = own;
    }
  }
  return open;
}

/** How many nodes each part holds, by its number. */
export function sizesOf(parts: Int32Array): readonly number[] {
  const sizes: number[] = [];
  for (const part of parts) {
    if (part >= 0) sizes[part] = (sizes[part] ?? 0) + 1;
  }
  return sizes;
}

/**
 * Marks in `shut` each part but the open floor that lies wholly on top of other things, such as the rim
 * of a tomb. Nobody has to get there, so as with a pocket, no place where nobody can stand is given
 * to it.
 */
export function shutPerched(
  { raised }: Layers,
  parts: Int32Array,
  open: number,
  shut: Uint8Array,
): void {
  const onFloor = new Uint8Array(shut.length);
  for (let node = 0; node < parts.length; node += 1) {
    const part = parts[node] ?? -1;
    if (part >= 0 && raised[node] !== 1) onFloor[part] = 1;
  }
  for (let part = 0; part < shut.length; part += 1) {
    if (part !== open && onFloor[part] !== 1) shut[part] = 1;
  }
}

/**
 * For each cell the largest size of a part that has a node in it, or in a cell at most `near` columns
 * beside it: apart for the nodes on something and for the bare ones.
 */
function largestAlong(
  { columns, rows, above, bare }: Layers,
  parts: Int32Array,
  sizes: readonly number[],
  near: number,
): { ground: Int32Array; nothing: Int32Array } {
  const ground = new Int32Array(columns * rows);
  const nothing = new Int32Array(columns * rows);
  for (let cell = 0; cell < ground.length; cell += 1) {
    const col = cell % columns;
    const first = cell - Math.min(col, near);
    const last = cell - col + Math.min(columns - 1, col + near);
    for (let node = cell; node >= 0; node = above[node] ?? -1) {
      const size = sizes[parts[node] ?? -1] ?? 0;
      if (size === 0) continue;
      const along = bare[node] === 1 ? nothing : ground;
      for (let other = first; other <= last; other += 1) {
        if (size > (along[other] ?? 0)) along[other] = size;
      }
    }
  }
  return { ground, nothing };
}

/**
 * 1 for each part that is a pocket: a body can leave it, though no step of the grid does. So from
 * one of its nodes `leads` to a node of a larger part within a step of its height, at most `near`
 * cells to each side. A part that `shut` marks already is not looked at again, and the marks are
 * added to it.
 */
export function pocketsOf(
  layers: Layers,
  parts: Int32Array,
  sizes: readonly number[],
  near: number,
  leads: (from: number, to: number) => boolean,
  shut: Uint8Array = new Uint8Array(sizes.length),
): Uint8Array {
  const { columns, rows, column: cellOf, y, above } = layers;
  const largest = Math.max(0, ...sizes);
  // All that is bare is at 0: what is more than a step from there has nothing to do with it.
  const { ground, nothing } = largestAlong(layers, parts, sizes, near);
  /** Whether any cell about this one may have a node of a larger part within a step of `height`. */
  const larger = (column: number, row: number, size: number, height: number): boolean => {
    const last = Math.min(rows - 1, row + near);
    const low = withinStep(height, 0);
    for (let z = Math.max(0, row - near); z <= last; z += 1) {
      const cell = z * columns + column;
      if ((ground[cell] ?? 0) > size || (low && (nothing[cell] ?? 0) > size)) return true;
    }
    return false;
  };
  /** Whether the body gets from the node, of a part of this size, into a larger part. */
  const leaves = (node: number, size: number): boolean => {
    const column = (cellOf[node] ?? 0) % columns;
    const row = ((cellOf[node] ?? 0) - column) / columns;
    // Far from all that is larger, as most of a floor is, there is nothing to look at.
    if (!larger(column, row, size, y[node] ?? 0)) return false;
    for (let z = Math.max(0, row - near); z <= Math.min(rows - 1, row + near); z += 1) {
      for (let x = Math.max(0, column - near); x <= Math.min(columns - 1, column + near); x += 1) {
        for (let other = z * columns + x; other >= 0; other = above[other] ?? -1) {
          const beside = parts[other] ?? -1;
          // A pocket is a gap between corners, and lies on the floor that it opens to.
          if ((sizes[beside] ?? 0) <= size || !withinStep(y[node] ?? 0, y[other] ?? 0)) continue;
          if (leads(node, other)) return true;
        }
      }
    }
    return false;
  };
  for (let node = 0; node < parts.length; node += 1) {
    const part = parts[node] ?? -1;
    const size = sizes[part] ?? largest;
    // Nothing is larger than the largest, so its nodes need no look.
    if (size === largest || shut[part] === 1) continue;
    if (leaves(node, size)) shut[part] = 1;
  }
  return shut;
}
