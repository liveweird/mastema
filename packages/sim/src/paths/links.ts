// Which nodes of the grid a body steps between: to the eight about its cell, where the movement goes
// there and back. Most of a floor is level: between cells that are level ground at one height, and
// between those that have nothing under them, the movement goes, and nothing is asked. Two nodes that
// one box holds up need no walk either. Every other step is walked.
import { moreThanStep } from '../sweep';
import { type Layers, reached } from './layers';
import { ACROSS, back, DOWN, SLANTS, STRAIGHT_STEPS } from './steps';

/**
 * Whether the movement goes from the middle of the cell of the first node to that of the second and
 * arrives at its height.
 */
export type Walks = (from: number, to: number) => boolean;

/** What `linksOf` writes beside the links. */
export interface Linking {
  /** For each node and step, the node that it comes to. Scratch, the same for every radius. */
  readonly ends: Int32Array;
  /**
   * How many pairs of nodes its steps join, some maybe counted twice. A search takes a step between
   * the two of a pair at most once, so it is all the room that its heap needs.
   */
  pairs: number;
}

export const linkingFor = ({ count }: Layers): Linking => ({
  ends: new Int32Array(8 * count),
  pairs: 0,
});

/** A node that is the only one of its cell, free and level: on ground, or over nothing. */
const ON_GROUND = 1;
const OVER_NOTHING = 2;

/** The bits of the steps of a link. */
const NORTH_WEST = 1 << 0;
const NORTH = 1 << 1;
const NORTH_EAST = 1 << 2;
const WEST = 1 << 3;
const EAST = 1 << 4;
const SOUTH_WEST = 1 << 5;
const SOUTH = 1 << 6;
const SOUTH_EAST = 1 << 7;
const ACROSS_SOUTH = SOUTH_WEST | SOUTH_EAST;

/** For each node `ON_GROUND`, `OVER_NOTHING`, or 0 for one that needs a closer look. */
function plainOf({ columns, rows, count, above, level, bare }: Layers, free: Uint8Array) {
  const plain = new Uint8Array(count);
  for (let node = 0; node < columns * rows; node += 1) {
    if (free[node] !== 1 || level[node] !== 1 || (above[node] ?? -1) >= 0) continue;
    plain[node] = bare[node] === 1 ? OVER_NOTHING : ON_GROUND;
  }
  return plain;
}

/** For each node, a bit for each step that leads from it to another node. */
export function linksOf(
  layers: Layers,
  free: Uint8Array,
  walks: Walks = () => false,
  linking: Linking = linkingFor(layers),
): Uint8Array {
  const { columns, rows, count, y, above, column, level, bare, firm } = layers;
  const links = new Uint8Array(count);
  const { ends } = linking;
  const plain = plainOf(layers, free);
  let pairs = 0;

  /** The lowest node of the cell that a step from this node goes to, or -1 outside the grid. */
  const toward = (node: number, step: number): number => {
    const cell = column[node] ?? 0;
    const col = cell % columns;
    const across = col + (ACROSS[step] ?? 0);
    const down = (cell - col) / columns + (DOWN[step] ?? 0);
    return across < 0 || across >= columns || down < 0 || down >= rows
      ? -1
      : down * columns + across;
  };
  /** The free node that a step from this node may come to, or -1. */
  const beside = (node: number, step: number): number => {
    const lowest = toward(node, step);
    if (lowest < 0) return -1;
    const own = y[node] ?? 0;
    const next = (above[lowest] ?? -1) < 0 ? lowest : reached(layers, lowest, own);
    const theirs = y[next] ?? 0;
    // Not a drop, nor too high to step on to.
    if (free[next] !== 1 || moreThanStep(own, theirs) || moreThanStep(theirs, own)) return -1;
    return next;
  };
  /** Whether both are on level ground at the height `own`, where the movement goes unasked. */
  const flat = (node: number, own: number): boolean =>
    level[node] === 1 && bare[node] !== 1 && y[node] === own;
  /** Whether the movement walks it both ways, and the way back comes to this node. */
  const walked = (node: number, step: number, next: number): boolean =>
    beside(next, back(step)) === node && walks(node, next) && walks(next, node);
  /** Links the two, the step there and the step back. */
  const join = (node: number, step: number, next: number): void => {
    links[node] = (links[node] ?? 0) | (1 << step);
    links[next] = (links[next] ?? 0) | (1 << back(step));
    ends[8 * node + step] = next;
    ends[8 * next + back(step)] = node;
    // Where one box holds the step, the step back may come to a node over this one: a pair more.
    const home = column[node] ?? 0;
    pairs += (above[home] ?? -1) >= 0 && reached(layers, home, y[next] ?? 0) !== node ? 2 : 1;
  };
  /** The step along x or z from a node that needs a closer look. */
  const straight = (node: number, step: number): void => {
    const next = beside(node, step);
    if (next < 0) return;
    const own = y[node] ?? 0;
    if (
      ((firm[node] ?? 0) & (1 << step)) !== 0 ||
      (flat(node, own) && flat(next, own) && beside(next, back(step)) === node) ||
      walked(node, step, next)
    ) {
      join(node, step, next);
    }
  };

  // In the order of the nodes: the lowest of every cell, then those above, which have their say last
  // where two nodes step to one. Where the floor is level, which is most of it, plain nodes of one
  // kind and height are linked here and now, east, south and across, with no question and no call.
  // Each is the only node of its cell, so nothing has to say where the step ends.
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < columns; col += 1) {
      const node = row * columns + col;
      if (free[node] !== 1) continue;
      const kind = plain[node] ?? 0;
      if (kind === 0) {
        for (const step of STRAIGHT_STEPS) straight(node, step);
        continue;
      }
      const height = y[node] ?? 0;
      let east = false;
      if (col < columns - 1) {
        east = plain[node + 1] === kind && y[node + 1] === height;
        if (east) {
          links[node] = (links[node] ?? 0) | EAST;
          links[node + 1] = (links[node + 1] ?? 0) | WEST;
          pairs += 1;
        } else straight(node, 4);
      }
      if (row === rows - 1) continue;
      const below = node + columns;
      if (plain[below] !== kind || y[below] !== height) {
        straight(node, 6);
        continue;
      }
      links[node] = (links[node] ?? 0) | SOUTH;
      links[below] = (links[below] ?? 0) | NORTH;
      pairs += 1;
      // Both ways across a square of four.
      if (!east || plain[below + 1] !== kind || y[below + 1] !== height) continue;
      links[node] = (links[node] ?? 0) | SOUTH_EAST;
      links[below + 1] = (links[below + 1] ?? 0) | NORTH_WEST;
      links[node + 1] = (links[node + 1] ?? 0) | SOUTH_WEST;
      links[below] = (links[below] ?? 0) | NORTH_EAST;
      pairs += 2;
    }
  }
  for (let node = columns * rows; node < count; node += 1) {
    if (free[node] !== 1) continue;
    for (const step of STRAIGHT_STEPS) straight(node, step);
  }

  /** Where the step leads from a node that is linked that way, or -1. */
  const linked = (node: number, step: number): number => {
    if (((links[node] ?? 0) & (1 << step)) === 0) return -1;
    const lowest = toward(node, step);
    return (above[lowest] ?? -1) < 0 ? lowest : (ends[8 * node + step] ?? -1);
  };
  // Across only when both cells beside the step lead there too. Both slants go by a step south, and
  // a node of a square of plain ones has them both already.
  for (let node = 0; node < count; node += 1) {
    const bits = links[node] ?? 0;
    if ((bits & SOUTH) === 0 || (bits & ACROSS_SOUTH) === ACROSS_SOUTH) continue;
    for (const { step, one, other } of SLANTS) {
      if (((links[node] ?? 0) & (1 << step)) !== 0) continue;
      const a = linked(node, one);
      if (a < 0) continue;
      const b = linked(node, other);
      if (b < 0) continue;
      const far = linked(a, other);
      if (far < 0 || far !== linked(b, one) || far !== beside(node, step)) continue;
      const own = y[node] ?? 0;
      if (
        ((firm[node] ?? 0) & (1 << step)) !== 0 ||
        (beside(far, back(step)) === node &&
          // The line goes through the corner that the two share, and over no third cell.
          ((flat(node, own) && flat(far, own)) || (walks(node, far) && walks(far, node))))
      ) {
        join(node, step, far);
      }
    }
  }
  linking.pairs = pairs;
  return links;
}
