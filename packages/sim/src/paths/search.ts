// A* over the nodes of a grid, with whole-number costs: a step to a neighbour, straight or across,
// wherever a link leads (`links.ts`). Everything it needs is made once, and a question touches only
// the nodes that it comes to: none is cleared for the next.
import { moreThanStep } from '../sweep';
import type { Layers } from './layers';
import { ACROSS, DOWN } from './steps';

/** What a step along x or z costs, and what one across costs: about the square root of 2 more. */
export const STRAIGHT = 10;
export const DIAGONAL = 14;

/**
 * Writes the nodes of a cheapest way from `start` to `goal` into `out`, both included, and returns
 * how many: 0 when there is none. `links` holds for each node the steps that lead from it.
 */
export type Search = (links: Uint8Array, start: number, goal: number, out: Int32Array) => number;

/**
 * The open cells, cheapest first: by the estimate of the whole way, then by the cost so far, then by
 * the cell number. So which way is found never depends on the order of the questions.
 */
function createHeap(capacity: number) {
  const estimates = new Int32Array(capacity);
  const costs = new Int32Array(capacity);
  const cells = new Int32Array(capacity);
  let size = 0;

  const earlier = (estimate: number, cost: number, cell: number, than: number): boolean => {
    const other = estimates[than] ?? 0;
    if (estimate !== other) return estimate < other;
    const otherCost = costs[than] ?? 0;
    return cost !== otherCost ? cost < otherCost : cell < (cells[than] ?? 0);
  };
  const move = (from: number, to: number): void => {
    estimates[to] = estimates[from] ?? 0;
    costs[to] = costs[from] ?? 0;
    cells[to] = cells[from] ?? 0;
  };
  const put = (at: number, estimate: number, cost: number, cell: number): void => {
    estimates[at] = estimate;
    costs[at] = cost;
    cells[at] = cell;
  };

  return {
    clear: (): void => {
      size = 0;
    },
    push: (estimate: number, cost: number, cell: number): void => {
      let at = size;
      size += 1;
      while (at > 0) {
        const parent = (at - 1) >> 1;
        if (!earlier(estimate, cost, cell, parent)) break;
        move(parent, at);
        at = parent;
      }
      put(at, estimate, cost, cell);
    },
    /** Takes out the first cell, or gives -1 when none is left. */
    pop: (): number => {
      if (size === 0) return -1;
      const first = cells[0] ?? -1;
      size -= 1;
      const estimate = estimates[size] ?? 0;
      const cost = costs[size] ?? 0;
      const cell = cells[size] ?? 0;
      let at = 0;
      while (at * 2 + 1 < size) {
        let child = at * 2 + 1;
        const next = child + 1;
        if (
          next < size &&
          earlier(estimates[next] ?? 0, costs[next] ?? 0, cells[next] ?? 0, child)
        ) {
          child = next;
        }
        // The last entry belongs here when no child comes before it.
        if (earlier(estimate, cost, cell, child)) break;
        move(child, at);
        at = child;
      }
      put(at, estimate, cost, cell);
      return first;
    },
  };
}

/**
 * A search over these nodes. `pairs` is how many pairs of nodes the links of any grid join: a step is
 * taken at most once between the two of a pair, for the one that is done with is not looked at
 * again. So without it every node has room for all its eight steps.
 */
export function createSearch(
  { columns, count: nodes, column: cellOf, y, above }: Layers,
  pairs: number = nodes * ACROSS.length,
): Search {
  const cost = new Int32Array(nodes);
  const parent = new Int32Array(nodes);
  // What the question of now knows of a node, and so whether `cost` and `parent` hold for it: its
  // number where a way has reached the node, one more once the node is done with. What an earlier
  // question left is lower.
  const marks = new Float64Array(nodes);
  let question = 0;
  // A node goes in again each time a neighbour finds it a cheaper way, and the start once.
  const open = createHeap(pairs + 1);
  let goalColumn = 0;
  let goalRow = 0;
  /** The cost of the way to the goal were nothing in it. */
  const rest = (column: number, row: number): number => {
    const across = Math.abs(column - goalColumn);
    const down = Math.abs(row - goalRow);
    return STRAIGHT * Math.max(across, down) + (DIAGONAL - STRAIGHT) * Math.min(across, down);
  };

  return (links, start, goal, out) => {
    const goalCell = cellOf[goal] ?? 0;
    goalColumn = goalCell % columns;
    goalRow = (goalCell - goalColumn) / columns;

    // Two numbers to a question: the node is reached, and it is done with.
    question += 2;
    const done = question + 1;
    open.clear();
    marks[start] = question;
    cost[start] = 0;
    open.push(0, 0, start);

    for (let node = open.pop(); node >= 0; node = open.pop()) {
      if (node === goal) break;
      if (marks[node] === done) continue;
      marks[node] = done;
      const cell = cellOf[node] ?? 0;
      const column = cell % columns;
      const row = (cell - column) / columns;
      const bits = links[node] ?? 0;
      const own = y[node] ?? 0;
      // The links of the node, the lowest step first. A link leads nowhere outside the grid.
      for (let left = bits; left !== 0; left &= left - 1) {
        const step = 31 - Math.clz32(left & -left);
        const dx = ACROSS[step] ?? 0;
        const dz = DOWN[step] ?? 0;
        const x = column + dx;
        const z = row + dz;
        let next = z * columns + x;
        // As `reached` does: the highest of that cell that a step up gets to.
        for (let up = above[next] ?? -1; up >= 0; up = above[up] ?? -1) {
          if (moreThanStep(y[up] ?? 0, own)) break;
          next = up;
        }
        if (marks[next] === done) continue;
        const through = (cost[node] ?? 0) + (dx !== 0 && dz !== 0 ? DIAGONAL : STRAIGHT);
        if (marks[next] === question && through >= (cost[next] ?? 0)) continue;
        marks[next] = question;
        cost[next] = through;
        parent[next] = node;
        open.push(through + rest(x, z), through, next);
      }
    }
    if ((marks[goal] ?? 0) < question) return 0;

    let count = 1;
    for (let node = goal; node !== start; node = parent[node] ?? start) count += 1;
    let node = goal;
    for (let at = count - 1; at >= 0; at -= 1) {
      out[at] = node;
      node = parent[node] ?? start;
    }
    return count;
  };
}
