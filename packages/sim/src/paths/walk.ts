// Whether a body walks straight from one place to another, by the movement's own rule (decision 29
// of docs/milestones/m4.md): it stands on what is under its middle (`footing.ts`), goes up and down
// by at most a step, never gets further off its ground than it was, and no change of height puts it
// into a box. The ground is the same between the borders of two boxes, so it is looked at once
// between each two that the line crosses: no edge is too narrow to be seen.
import { type Footing, footingAt, OFF } from '../footing';
import type { Near } from '../near';
import { TOUCH } from '../sweep';
import type { Body, Box, IWorldQuery, SweepHit } from '../world-query';
import { CELL, type Frame } from './grid';
import { type Layers, nodeAt } from './layers';

/** What is known of the ground of a stretch without asking. */
const UNKNOWN = 0;
/** All of it is ground at the height at which the body is. */
const GROUND = 1;
/** All of it is over nothing. */
const NOTHING = 2;

/**
 * The cells to a side of a tile: 2 m. A stretch of a line that lies over tiles of one height is
 * walked at once, and no stretch of the length of a tile lies over more than four.
 */
const TILE = 8;

/**
 * For each tile the height at which all of its cells are level ground, or `NaN`. It is the height of
 * the lowest node of its first cell, so that a floor under a gallery counts, and the gallery does not.
 */
function tilesOf({ columns, rows }: Frame, layers: Layers): Float64Array {
  const across = Math.ceil(columns / TILE);
  const heights = new Float64Array(across * Math.ceil(rows / TILE));
  for (let tile = 0; tile < heights.length; tile += 1) {
    const left = (tile % across) * TILE;
    const top = Math.floor(tile / across) * TILE;
    let height = layers.y[top * columns + left] ?? NaN;
    const right = Math.min(columns, left + TILE);
    const bottom = Math.min(rows, top + TILE);
    // Up to the first cell that says it is not so.
    for (let row = top; row < bottom && !Number.isNaN(height); row += 1) {
      for (let column = left; column < right; column += 1) {
        const node = nodeAt(layers, row * columns + column, height);
        if (node < 0 || layers.level[node] !== 1 || layers.bare[node] === 1) {
          height = NaN;
          break;
        }
      }
    }
    heights[tile] = height;
  }
  return heights;
}

/** Whether a stretch of a way, gone with the feet at `y` by a body of this size, may not be taken. */
export type Barred = (
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  y: number,
  height: number,
  radius: number,
) => boolean;

export interface Walk {
  /**
   * The height at which a body swept as `swept`, of the radius `radius`, arrives when it walks
   * straight from x, z with its feet at `y`, or `NaN` when it does not get there. With `trusted`, a
   * line on which the height never changes is not swept: for one who knows that nothing is in the
   * way of a body at that height. Each stretch of one height is shown to `barred`.
   */
  to(
    swept: Body,
    radius: number,
    x: number,
    z: number,
    y: number,
    toX: number,
    toZ: number,
    trusted?: boolean,
    barred?: Barred,
  ): number;
}

/**
 * Walks through a world of these boxes. `near` is their near grid, and `layers` says which cells are
 * level, so that most of a line is walked without a look at the boxes.
 */
export function createWalk(
  world: Pick<IWorldQuery, 'sweep' | 'ground'>,
  boxes: readonly Box[],
  near: Near,
  frame: Frame,
  layers: Layers,
): Walk {
  const { originX, originZ, columns, rows } = frame;
  // Scratch for one walk. A line crosses no box's border more than twice.
  const cuts = new Float64Array(2 * boxes.length + 3);
  const at = { x: 0, z: 0 };
  const start = { x: 0, y: 0, z: 0 };
  const goal = { x: 0, y: 0, z: 0 };
  const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
  const footed = { y: 0 };
  const tiles = tilesOf(frame, layers);
  const tilesAcross = Math.ceil(columns / TILE);

  /** Whether all the ground about a stretch no longer than a tile is at `y`, told by its tiles. */
  const flat = (ax: number, az: number, bx: number, bz: number, y: number): boolean => {
    const left = Math.floor((Math.min(ax, bx) - TOUCH - originX) / CELL);
    const right = Math.floor((Math.max(ax, bx) + TOUCH - originX) / CELL);
    const top = Math.floor((Math.min(az, bz) - TOUCH - originZ) / CELL);
    const bottom = Math.floor((Math.max(az, bz) + TOUCH - originZ) / CELL);
    if (left < 0 || top < 0 || right >= columns || bottom >= rows) return false;
    const firstAcross = Math.floor(left / TILE);
    const lastAcross = Math.floor(right / TILE);
    const lastDown = Math.floor(bottom / TILE);
    for (let down = Math.floor(top / TILE); down <= lastDown; down += 1) {
      for (let across = firstAcross; across <= lastAcross; across += 1) {
        if (tiles[down * tilesAcross + across] !== y) return false;
      }
    }
    return true;
  };

  const stops = (
    body: Body,
    x: number,
    z: number,
    y: number,
    toX: number,
    toZ: number,
  ): boolean => {
    start.x = x;
    start.y = goal.y = y;
    start.z = z;
    goal.x = toX;
    goal.z = toZ;
    return world.sweep(body, start, goal, hit);
  };

  /** What the cells about a short stretch say of its ground, for a body at `y`. */
  const known = (ax: number, az: number, bx: number, bz: number, y: number): number => {
    const left = Math.floor((Math.min(ax, bx) - TOUCH - originX) / CELL);
    const right = Math.floor((Math.max(ax, bx) + TOUCH - originX) / CELL);
    const top = Math.floor((Math.min(az, bz) - TOUCH - originZ) / CELL);
    const bottom = Math.floor((Math.max(az, bz) + TOUCH - originZ) / CELL);
    if (left < 0 || top < 0 || right >= columns || bottom >= rows) return UNKNOWN;
    let all = -1;
    for (let row = top; row <= bottom; row += 1) {
      for (let column = left; column <= right; column += 1) {
        const node = nodeAt(layers, row * columns + column, y);
        if (node < 0 || layers.level[node] !== 1) return UNKNOWN;
        const here = layers.bare[node] === 1 ? NOTHING : GROUND;
        if (all >= 0 && here !== all) return UNKNOWN;
        all = here;
      }
    }
    return Math.max(all, UNKNOWN);
  };

  /** Adds the share of the line to the cuts, where it falls within the stretch, in order. */
  const cut = (count: number, share: number, from: number, to: number): number => {
    if (share <= from || share >= to) return count;
    let place = count;
    for (; place > 0 && (cuts[place - 1] ?? 0) > share; place -= 1) {
      cuts[place] = cuts[place - 1] ?? 0;
    }
    cuts[place] = share;
    return count + 1;
  };

  /**
   * Writes into `cuts` the two ends of the stretch from the share `a` to the share `b` of the line,
   * and between them where it crosses a border of a box. Returns how many.
   */
  const cutsOf = (
    x: number,
    z: number,
    wayX: number,
    wayZ: number,
    a: number,
    b: number,
  ): number => {
    start.x = x + wayX * a;
    start.z = z + wayZ * a;
    goal.x = x + wayX * b;
    goal.z = z + wayZ * b;
    const found = near.find(start, goal, TOUCH);
    let count = 0;
    for (let one = 0; one < found; one += 1) {
      const box = boxes[near.found[one] ?? 0];
      if (!box) continue;
      const { centre, size } = box;
      // Where the line is between the two faces across each axis.
      let enters = -Infinity;
      let leaves = Infinity;
      if (wayX !== 0) {
        const first = (centre.x - size.x / 2 - TOUCH - x) / wayX;
        const second = (centre.x + size.x / 2 + TOUCH - x) / wayX;
        enters = Math.min(first, second);
        leaves = Math.max(first, second);
      } else if (Math.abs(x - centre.x) > size.x / 2 + TOUCH) continue;
      if (wayZ !== 0) {
        const first = (centre.z - size.z / 2 - TOUCH - z) / wayZ;
        const second = (centre.z + size.z / 2 + TOUCH - z) / wayZ;
        enters = Math.max(enters, Math.min(first, second));
        leaves = Math.min(leaves, Math.max(first, second));
      } else if (Math.abs(z - centre.z) > size.z / 2 + TOUCH) continue;
      if (enters > leaves) continue;
      count = cut(count, enters, a, b);
      count = cut(count, leaves, a, b);
    }
    for (let place = count; place > 0; place -= 1) cuts[place] = cuts[place - 1] ?? 0;
    cuts[0] = a;
    cuts[count + 1] = b;
    return count + 2;
  };

  return {
    to(swept, radius, x, z, y, toX, toZ, trusted = false, barred) {
      const wayX = toX - x;
      const wayZ = toZ - z;
      at.x = x;
      at.z = z;
      // A level cell tells it without a look at the boxes.
      let off =
        known(x, z, x, z, y) === GROUND ? OFF.ground : OFF[footingAt(world, radius, at, y, footed)];
      // Where the body is that has yet to be swept on, and the height at which it goes.
      let runX = x;
      let runZ = z;
      let height = y;
      let changed = false;
      const pieces = Math.max(1, Math.ceil(Math.sqrt(wayX * wayX + wayZ * wayZ) / CELL));
      for (let piece = 0; piece < pieces; piece += 1) {
        const a = piece / pieces;
        const reach = Math.min(pieces, piece + TILE);
        const far = reach / pieces;
        if (flat(x + wayX * a, z + wayZ * a, x + wayX * far, z + wayZ * far, height)) {
          off = OFF.ground;
          piece = reach - 1;
          continue;
        }
        const b = (piece + 1) / pieces;
        const is = known(x + wayX * a, z + wayZ * a, x + wayX * b, z + wayZ * b, height);
        if (is === GROUND) {
          off = OFF.ground;
          continue;
        }
        if (is === NOTHING) {
          if (off < OFF.drop) return NaN;
          continue;
        }
        const count = cutsOf(x, z, wayX, wayZ, a, b);
        // The end of the line is a place of its own, for a border counts.
        const ends = piece === pieces - 1 ? count : count - 1;
        for (let one = 0; one < ends; one += 1) {
          const from = cuts[one] ?? b;
          const till = one + 1 < count ? (cuts[one + 1] ?? b) : from;
          const middle = (from + till) / 2;
          at.x = middle === 1 ? toX : x + wayX * middle;
          at.z = middle === 1 ? toZ : z + wayZ * middle;
          // Again after each change, for where tops lie over each other the next is a step on.
          for (;;) {
            const footing: Footing = footingAt(world, radius, at, height, footed);
            if (OFF[footing] > off) return NaN;
            off = OFF[footing];
            if (footing !== 'ground' || Math.abs(footed.y - height) <= TOUCH) break;
            // The ground changes where this stretch begins.
            const changeX = from === 1 ? toX : x + wayX * from;
            const changeZ = from === 1 ? toZ : z + wayZ * from;
            if (stops(swept, runX, runZ, height, changeX, changeZ)) return NaN;
            if (barred?.(runX, runZ, changeX, changeZ, height, swept.height, radius)) return NaN;
            height = footed.y;
            runX = changeX;
            runZ = changeZ;
            // At another height other boxes are in the way. The sweep that goes on from here asks
            // for room at this place too, as the movement does.
            changed = true;
          }
        }
      }
      if ((changed || !trusted) && stops(swept, runX, runZ, height, toX, toZ)) return NaN;
      if (barred?.(runX, runZ, toX, toZ, height, swept.height, radius)) return NaN;
      return height;
    },
  };
}
