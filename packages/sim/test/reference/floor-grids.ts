// The grids of the radii as they were built before the building was made quick: the free nodes, the
// links, the parts and the pockets (see `floor-layers.ts`). A fire closes a node only where it burns
// at the height of the node, by the rule of `fires.ts`.
import { type Body, type Box, CLEARANCE, type IWorldQuery } from '../../src';
import { withinStep } from '../../src/footing';
import { type Fire, reachesHeight } from '../../src/fires';
import { createNear, type Near } from '../../src/near';
import { CELL, type Frame, frameOf, MARGIN, middleOf } from '../../src/paths/grid';
import { ACROSS, back, DOWN, SLANTS, STRAIGHT_STEPS } from '../../src/paths/steps';
import { level, moreThanStep, TOUCH } from '../../src/sweep';
import { type Layers, layersOf, reached } from './floor-layers';
import { createWalk } from './floor-walk';

/** How many cells to each side of a place are looked at for one that it leads to straight. */
const NEAR = 3;

/** The cells to a side of the piece of the floor that the near grid is asked about at once: 2 m. */
const PIECE = 8;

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
 * comes nearer to the middle of the cell than its radius and `MARGIN`, and no fire burns it. It takes
 * the floor piece by piece and looks at the boxes that `near`, the grid of the same boxes, finds
 * about each. Without `layers` there is one floor, at 0.
 */
function freeCells(
  frame: Frame,
  boxes: readonly Box[],
  body: Body,
  fires: readonly Fire[],
  near: Near,
  layers: Layers,
): Uint8Array {
  const { originX, originZ, columns, rows } = frame;
  const free = new Uint8Array(layers.count).fill(1);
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
  for (let node = 0; node < layers.count; node += 1) {
    if (layers.brink[node] === 1) free[node] = 0;
    const cell = layers.column[node] ?? 0;
    const x = middleOf(originX, cell % columns);
    const z = middleOf(originZ, Math.floor(cell / columns));
    const feet = layers.y[node] ?? 0;
    const near = fires.filter(({ y, radius }) => reachesHeight(y, radius, feet, body.height));
    if (burnsOn(near, x, z, x, z, body.radius)) free[node] = 0;
  }
  return free;
}

/** Whether the straight line between the two places comes into a fire, or within `MARGIN` of it. */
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
 * For each node, which connected part of the grid it is in, and -1 for a closed one. Two nodes of one
 * part have a way between them. A step across needs both cells beside it, so the steps along x and z
 * say which parts there are.
 */
function partsOf(layers: Layers, free: Uint8Array, links: Uint8Array): Int32Array {
  const { columns, column, y, above } = layers;
  const parts = new Int32Array(layers.count).fill(-1);
  const open = new Int32Array(layers.count);
  let part = 0;
  let count = 0;
  const reach = (node: number): void => {
    if (free[node] !== 1 || parts[node] !== -1) return;
    parts[node] = part;
    open[count] = node;
    count += 1;
  };
  for (let first = 0; first < parts.length; first += 1) {
    if (free[first] !== 1 || parts[first] !== -1) continue;
    reach(first);
    while (count > 0) {
      count -= 1;
      const node = open[count] ?? 0;
      const own = y[node] ?? 0;
      const bits = links[node] ?? 0;
      for (let step = 0; step < ACROSS.length; step += 1) {
        const dx = ACROSS[step] ?? 0;
        const dz = DOWN[step] ?? 0;
        if ((dx !== 0 && dz !== 0) || (bits & (1 << step)) === 0) continue;
        let next = (column[node] ?? 0) + dz * columns + dx;
        while ((above[next] ?? -1) >= 0 && !moreThanStep(y[above[next] ?? 0] ?? 0, own)) {
          next = above[next] ?? 0;
        }
        reach(next);
      }
    }
    part += 1;
  }
  return parts;
}

/** How many nodes each part holds, by its number. */
function sizesOf(parts: Int32Array): readonly number[] {
  const sizes: number[] = [];
  for (const part of parts) {
    if (part >= 0) sizes[part] = (sizes[part] ?? 0) + 1;
  }
  return sizes;
}

/**
 * The part with the most nodes that are neither over nothing nor on top of something, and of those
 * with as many the largest.
 */
function openFloorOf(
  { bare, raised }: Layers,
  parts: Int32Array,
  sizes: readonly number[],
): number {
  const floor = sizes.map(() => 0);
  parts.forEach((part, node) => {
    if (part >= 0 && bare[node] !== 1 && raised[node] !== 1) floor[part] = (floor[part] ?? 0) + 1;
  });
  const byFloor = sizes
    .map((size, part) => ({ part, size, floor: floor[part] ?? 0 }))
    .sort((a, b) => b.floor - a.floor || b.size - a.size || a.part - b.part);
  return byFloor[0]?.part ?? -1;
}

/**
 * Marks in `shut` each part but the open floor that lies wholly on top of other things, such as the rim
 * of a tomb. Nobody has to get there, so as with a pocket, no place where nobody can stand is given
 * to it.
 */
function shutPerched({ raised }: Layers, parts: Int32Array, open: number, shut: Uint8Array): void {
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
 * 1 for each part that is a pocket: a body can leave it, though no step of the grid does. So from
 * one of its nodes `leads` to a node of a larger part within a step of its height, at most `near`
 * cells to each side. A part that `shut` marks already is not looked at again, and the marks are
 * added to it.
 */
export function pocketsOf(
  { columns, rows, column: cellOf, y, above }: Layers,
  parts: Int32Array,
  sizes: readonly number[],
  near: number,
  leads: (from: number, to: number) => boolean,
  shut: Uint8Array = new Uint8Array(sizes.length),
): Uint8Array {
  const largest = Math.max(0, ...sizes);
  /** Whether the body gets from the node, of a part of this size, into a larger part. */
  const leaves = (node: number, size: number): boolean => {
    const column = (cellOf[node] ?? 0) % columns;
    const row = ((cellOf[node] ?? 0) - column) / columns;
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
/**
 * Whether the movement goes from the middle of the cell of the first node to that of the second and
 * arrives at its height.
 */
export type Walks = (from: number, to: number) => boolean;

/** For each node, a bit for each step that leads from it to another node. */
function linksOf(layers: Layers, free: Uint8Array, walks: Walks = () => false): Uint8Array {
  const { columns, rows, count, y, above, column, firm } = layers;
  const links = new Uint8Array(count);
  /** For each node and step, the node that it comes to, where its bit is set. */
  const ends = new Int32Array(8 * count);

  /** The free node that a step from this node may come to, or -1. */
  const beside = (node: number, step: number): number => {
    const cell = column[node] ?? 0;
    const col = cell % columns;
    const across = col + (ACROSS[step] ?? 0);
    const down = (cell - col) / columns + (DOWN[step] ?? 0);
    if (across < 0 || across >= columns || down < 0 || down >= rows) return -1;
    const own = y[node] ?? 0;
    const lowest = down * columns + across;
    const next = (above[lowest] ?? -1) < 0 ? lowest : reached(layers, lowest, own);
    const theirs = y[next] ?? 0;
    // Not a drop, nor too high to step on to.
    if (free[next] !== 1 || moreThanStep(own, theirs) || moreThanStep(theirs, own)) return -1;
    return next;
  };
  /**
   * Whether the step leads there and back. One box holds it, or it is walked both ways and the way
   * back comes to this node.
   */
  const goes = (node: number, step: number, next: number): boolean =>
    ((firm[node] ?? 0) & (1 << step)) !== 0 ||
    (beside(next, back(step)) === node && walks(node, next) && walks(next, node));
  /** Links the two where the step there and the step back come to each other. */
  const join = (node: number, step: number, next: number): void => {
    links[node] = (links[node] ?? 0) | (1 << step);
    links[next] = (links[next] ?? 0) | (1 << back(step));
    ends[8 * node + step] = next;
    ends[8 * next + back(step)] = node;
  };

  for (let node = 0; node < count; node += 1) {
    if (free[node] !== 1) continue;
    for (const step of STRAIGHT_STEPS) {
      const next = beside(node, step);
      if (next >= 0 && goes(node, step, next)) join(node, step, next);
    }
  }
  /** Where the step leads from a node that is linked that way, or -1. */
  const linked = (node: number, step: number): number =>
    ((links[node] ?? 0) & (1 << step)) === 0 ? -1 : (ends[8 * node + step] ?? -1);
  // Across only when both cells beside the step lead there too.
  for (let node = 0; node < count; node += 1) {
    if (free[node] !== 1) continue;
    for (const { step, one, other } of SLANTS) {
      const a = linked(node, one);
      const b = linked(node, other);
      if (a < 0 || b < 0) continue;
      const far = linked(a, other);
      if (far < 0 || far !== linked(b, one) || far !== beside(node, step)) continue;
      if (goes(node, step, far)) join(node, step, far);
    }
  }
  return links;
}

/** The grid for bodies of one radius. */
export interface FloorGrid {
  readonly radius: number;
  readonly free: Uint8Array;
  readonly links: Uint8Array;
  readonly parts: Int32Array;
  readonly shut: Uint8Array;
  readonly open: number;
}

/** The nodes of the floors and the grid for each radius of the bodies, built as they were. */
export function floorGrids(
  world: Pick<IWorldQuery, 'sweep' | 'ground'>,
  boxes: readonly Box[],
  bodies: readonly Body[],
  fires: readonly Fire[] = [],
): { frame: Frame; layers: Layers; grids: FloorGrid[] } {
  const frame = frameOf(boxes, bodies, fires);
  const { originX, originZ, columns } = frame;
  const layers = layersOf(frame, boxes);
  const near = createNear(boxes);
  const walk = createWalk(world, boxes, near, frame, layers);
  const column = (node: number): number => middleOf(originX, (layers.column[node] ?? 0) % columns);
  const row = (node: number): number =>
    middleOf(originZ, Math.floor((layers.column[node] ?? 0) / columns));
  const heightOf = (node: number): number => layers.y[node] ?? 0;

  const gridOf = (radius: number): FloorGrid => {
    const height = Math.max(
      ...bodies.filter((body) => body.radius === radius).map((body) => body.height),
    );
    const free = freeCells(frame, boxes, { radius, height }, fires, near, layers);
    const grown = { radius: radius + CLEARANCE, height };
    const walks = (from: number, to: number, trusted: boolean): boolean => {
      const [x, z, toX, toZ] = [column(from), row(from), column(to), row(to)];
      const arrives = walk.to(grown, radius, x, z, heightOf(from), toX, toZ, trusted);
      return Math.abs(arrives - heightOf(to)) <= TOUCH;
    };
    const links = linksOf(layers, free, (from, to) => walks(from, to, true));
    const parts = partsOf(layers, free, links);
    const sizes = sizesOf(parts);
    const open = openFloorOf(layers, parts, sizes);
    const shut = new Uint8Array(sizes.length);
    shutPerched(layers, parts, open, shut);
    pocketsOf(layers, parts, sizes, NEAR, (from, to) => walks(from, to, false), shut);
    return { radius, free, links, parts, shut, open };
  };
  return { frame, layers, grids: [...new Set(bodies.map(({ radius }) => radius))].map(gridOf) };
}
