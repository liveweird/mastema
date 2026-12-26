// Which nodes of the grid a body steps between: to the eight about its cell, where the movement goes
// there and back. Two free nodes that one box holds up always do, for nothing is in the way between
// them. Every other step is walked.
import { moreThanStep } from '../sweep';
import { type Layers, reached } from './layers';
import { ACROSS, back, DOWN, SLANTS, STRAIGHT_STEPS } from './steps';

/**
 * Whether the movement goes from the middle of the cell of the first node to that of the second and
 * arrives at its height.
 */
export type Walks = (from: number, to: number) => boolean;

/** For each node, a bit for each step that leads from it to another node. */
export function linksOf(layers: Layers, free: Uint8Array, walks: Walks = () => false): Uint8Array {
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
