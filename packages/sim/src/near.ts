// Which boxes stand near a place on the floor: a grid of cells over x and z, built once from the
// boxes of a world (ADR 0004). Height plays no part in it.
import type { Box, Point } from './world-query.ts';

/** The side of a cell, in metres. Only the speed of a question depends on it, never an answer. */
const CELL = 2;

/** A place on the floor: its height counts for nothing. */
type Place = Pick<Point, 'x' | 'z'>;

export interface Near {
  /**
   * Finds every box whose footprint touches the rectangle about `from` and `to`, grown by `grow`
   * metres on every side, its border counted. Writes their indices into `found` and returns how
   * many: each box once, in no order to rely on. Boxes that only lie in the same cells come too, so
   * whoever asks still tests each. The next question writes over the answer.
   */
  find(from: Place, to: Place, grow: number): number;
  readonly found: Readonly<Int32Array>;
}

/** The near grid of these boxes. A box is known by its index in the list. */
export function createNear(boxes: readonly Box[]): Near {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const { centre, size } of boxes) {
    minX = Math.min(minX, centre.x - size.x / 2);
    minZ = Math.min(minZ, centre.z - size.z / 2);
    maxX = Math.max(maxX, centre.x + size.x / 2);
    maxZ = Math.max(maxZ, centre.z + size.z / 2);
  }
  // A world with nothing in it is a grid of one empty cell.
  if (boxes.length === 0) minX = minZ = maxX = maxZ = 0;
  const originX = Math.floor(minX / CELL) * CELL;
  const originZ = Math.floor(minZ / CELL) * CELL;
  const columns = Math.floor((maxX - originX) / CELL) + 1;
  const rows = Math.floor((maxZ - originZ) / CELL) + 1;
  // Places outside the grid count to its outermost cells. A place further along never gets a lower
  // cell, rounding or not: so a box and a rectangle that share a point share its cell.
  const columnOf = (x: number): number =>
    Math.min(columns - 1, Math.max(0, Math.floor((x - originX) / CELL)));
  const rowOf = (z: number): number =>
    Math.min(rows - 1, Math.max(0, Math.floor((z - originZ) / CELL)));

  /** Calls `visit` for every cell that the box's footprint touches. */
  const cellsOf = ({ centre, size }: Box, visit: (cell: number) => void): void => {
    const right = columnOf(centre.x + size.x / 2);
    const last = rowOf(centre.z + size.z / 2);
    for (let row = rowOf(centre.z - size.z / 2); row <= last; row += 1) {
      for (let column = columnOf(centre.x - size.x / 2); column <= right; column += 1) {
        visit(row * columns + column);
      }
    }
  };

  // The boxes of cell `n` are those of `items` from `starts[n]` up to `starts[n + 1]`.
  const starts = new Int32Array(columns * rows + 1);
  for (const box of boxes) {
    cellsOf(box, (cell) => {
      starts[cell + 1] = (starts[cell + 1] ?? 0) + 1;
    });
  }
  for (let cell = 1; cell < starts.length; cell += 1) {
    starts[cell] = (starts[cell] ?? 0) + (starts[cell - 1] ?? 0);
  }
  const items = new Int32Array(starts[columns * rows] ?? 0);
  const filled = starts.slice();
  for (const [index, box] of boxes.entries()) {
    cellsOf(box, (cell) => {
      const next = filled[cell] ?? 0;
      items[next] = index;
      filled[cell] = next + 1;
    });
  }

  const found = new Int32Array(boxes.length);
  /** The last question that found each box, by which one in several cells is given once. */
  const seen = new Float64Array(boxes.length);
  let question = 0;

  return {
    found,
    find(from, to, grow) {
      const left = columnOf(Math.min(from.x, to.x) - grow);
      const right = columnOf(Math.max(from.x, to.x) + grow);
      const last = rowOf(Math.max(from.z, to.z) + grow);
      let count = 0;
      question += 1;
      for (let row = rowOf(Math.min(from.z, to.z) - grow); row <= last; row += 1) {
        for (let cell = row * columns + left; cell <= row * columns + right; cell += 1) {
          const end = starts[cell + 1] ?? 0;
          for (let item = starts[cell] ?? 0; item < end; item += 1) {
            const index = items[item] ?? 0;
            if (seen[index] === question) continue;
            seen[index] = question;
            found[count] = index;
            count += 1;
          }
        }
      }
      return count;
    },
  };
}
