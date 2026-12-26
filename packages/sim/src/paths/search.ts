// A* over the cells of a grid, with whole-number costs: a step to a neighbour, straight or across,
// and no step across that cuts the corner of a closed cell. Everything it needs is made once, and a
// question touches only the cells that it comes to: none is cleared for the next.

/** What a step along x or z costs, and what one across costs: about the square root of 2 more. */
export const STRAIGHT = 10;
export const DIAGONAL = 14;

/** The steps to the eight neighbours: along x, and along z. */
const ACROSS = [-1, 0, 1, -1, 1, -1, 0, 1] as const;
const DOWN = [-1, -1, -1, 0, 0, 1, 1, 1] as const;

/**
 * Writes the cells of a cheapest way from `start` to `goal` into `out`, both included, and returns
 * how many: 0 when there is none. `free` holds 1 for each cell that may be entered.
 */
export type Search = (free: Uint8Array, start: number, goal: number, out: Int32Array) => number;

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

export function createSearch(columns: number, rows: number): Search {
  const cells = columns * rows;
  const cost = new Int32Array(cells);
  const parent = new Int32Array(cells);
  // What the question of now knows of a cell, and so whether `cost` and `parent` hold for it: its
  // number where a way has reached the cell, one more once the cell is done with. What an earlier
  // question left is lower.
  const marks = new Float64Array(cells);
  let question = 0;
  // A cell goes in again each time a neighbour finds it a cheaper way, so 8 times at most.
  const open = createHeap(cells * ACROSS.length + 1);
  let goalColumn = 0;
  let goalRow = 0;
  /** The cost of the way to the goal were nothing in it. */
  const rest = (column: number, row: number): number => {
    const across = Math.abs(column - goalColumn);
    const down = Math.abs(row - goalRow);
    return STRAIGHT * Math.max(across, down) + (DIAGONAL - STRAIGHT) * Math.min(across, down);
  };

  return (free, start, goal, out) => {
    goalColumn = goal % columns;
    goalRow = (goal - goalColumn) / columns;

    // Two numbers to a question: the cell is reached, and it is done with.
    question += 2;
    const done = question + 1;
    open.clear();
    marks[start] = question;
    cost[start] = 0;
    open.push(0, 0, start);

    for (let cell = open.pop(); cell >= 0; cell = open.pop()) {
      if (cell === goal) break;
      if (marks[cell] === done) continue;
      marks[cell] = done;
      const column = cell % columns;
      const row = (cell - column) / columns;
      for (let step = 0; step < ACROSS.length; step += 1) {
        const dx = ACROSS[step] ?? 0;
        const dz = DOWN[step] ?? 0;
        const x = column + dx;
        const z = row + dz;
        if (x < 0 || x >= columns || z < 0 || z >= rows) continue;
        const next = z * columns + x;
        if (free[next] !== 1 || marks[next] === done) continue;
        const slant = dx !== 0 && dz !== 0;
        // Across only when both cells beside the step are free.
        if (slant && (free[cell + dx] !== 1 || free[cell + dz * columns] !== 1)) continue;
        const through = (cost[cell] ?? 0) + (slant ? DIAGONAL : STRAIGHT);
        if (marks[next] === question && through >= (cost[next] ?? 0)) continue;
        marks[next] = question;
        cost[next] = through;
        parent[next] = cell;
        open.push(through + rest(x, z), through, next);
      }
    }
    if ((marks[goal] ?? 0) < question) return 0;

    let count = 1;
    for (let cell = goal; cell !== start; cell = parent[cell] ?? start) count += 1;
    let cell = goal;
    for (let at = count - 1; at >= 0; at -= 1) {
      out[at] = cell;
      cell = parent[cell] ?? start;
    }
    return count;
  };
}
