// Ways on foot through the boxes of a room, over all its floors: a search over a grid for each body
// radius, then pulled straight where the movement walks straight (ADR 0008, docs/design/ai.md). Once
// built, a question makes nothing but the waypoints that the caller's array lacks.
import {
  type Body,
  type Box,
  CLEARANCE,
  type IWorldQuery,
  type PathQuery,
  type Point,
  STEP,
  type SweepHit,
  type Waypoint,
  WAYPOINTS,
} from '../world-query';
import type { Fire } from '../fires';
import { footingAt, withinStep } from '../footing';
import { TOUCH } from '../sweep';
import { createNear } from '../near';
import { burnsOn, CELL, middleOf, untilFire } from './grid';
import { type Grid, gridsOf, NEAR } from './grids';
import { nodeAt } from './layers';
import { createSearch } from './search';
import { type Barred, createWalk } from './walk';

/**
 * How far past the first floor that it meets the look for a free cell at the height of a place goes
 * on, in metres, before it gives up.
 */
const SOUGHT = 8;
/**
 * How far above or below the feet at a place a node may lie that it leads to, in metres: as many
 * treads as a walk of `NEAR` cells goes over. So no walk is tried to the top of a wall.
 */
const CLIMB = 4 * STEP;
/** Any connected part of the grid. */
const ANY = -1;

/** Where a way meets the grid. */
interface End {
  /** The node. */
  cell: number;
  /** Whether the place itself leads straight to the cell, and so belongs to the way. */
  joined: boolean;
  /** Whether the way ends at this place, so that it is walked from the cell to it. */
  last: boolean;
}

/**
 * The ways through a world of these boxes, for bodies of these radii, round the fires. `world` sweeps
 * through the same boxes and says what lies under a body in them. `now` is that world as it stands in
 * the run, where barrels and crates may have fallen apart: only whether a body walks straight to a
 * place asks it, so the grids and the routes never change.
 */
export function createPaths(
  world: Pick<IWorldQuery, 'sweep' | 'ground'>,
  boxes: readonly Box[],
  bodies: readonly Body[],
  fires: readonly Fire[] = [],
  now: Pick<IWorldQuery, 'sweep' | 'ground'> = world,
): PathQuery {
  const { frame, layers, walk, grids } = gridsOf(world, boxes, bodies, fires);
  // A box that has gone from `now` leaves a border at which the walk looks once more than it must.
  const walkNow = now === world ? walk : createWalk(now, boxes, createNear(boxes), frame, layers);
  const { originX, originZ, columns, rows } = frame;
  const { y: heights, above, column: cellOf } = layers;
  const search = createSearch(layers, Math.max(0, ...grids.map(({ pairs }) => pairs)));
  /** For a question of no one height: a fire that would reach the tallest is kept clear of. */
  const tallest = Math.max(0, ...bodies.map(({ height }) => height));
  /** Scratch: the body of one question. */
  const asks = { radius: 0, height: 0 };
  const sized = (radius: number, height: number): Body => {
    asks.radius = radius;
    asks.height = height;
    return asks;
  };
  const burns: Barred = (fromX, fromZ, toX, toZ, y, height, radius) =>
    burnsOn(fires, fromX, fromZ, toX, toZ, y, sized(radius, height));

  // Scratch for one question.
  const cells = new Int32Array(layers.count);
  /** The places of the way, from one end to the other. */
  const lineX = new Float64Array(layers.count + 2);
  const lineY = new Float64Array(layers.count + 2);
  const lineZ = new Float64Array(layers.count + 2);
  const first: End = { cell: -1, joined: false, last: false };
  const second: End = { cell: -1, joined: false, last: true };
  const footed = { y: 0 };
  const stood = { x: 0, y: 0, z: 0 };
  const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };
  const swept = { radius: 0, height: 0 };

  /** The height of the feet of a body of this radius that is at the place. */
  const settled = (radius: number, at: Point, on: Pick<IWorldQuery, 'ground'> = world): number => {
    const footing = footingAt(on, radius, at, at.y, footed);
    if (footing !== 'drop') return footed.y;
    // In the air: what is below.
    const under = on.ground(0, at);
    return under > -Infinity ? under : at.y;
  };

  /**
   * The height at which a way that goes straight from the first place, with its feet at `y`, comes to
   * the second, or `NaN` where nothing walks there or it would burn the body at a height it passes.
   */
  const open = (
    body: Body,
    radius: number,
    x: number,
    z: number,
    y: number,
    toX: number,
    toZ: number,
  ): number => walk.to(body, radius, x, z, y, toX, toZ, false, burns);

  const column = (node: number): number => middleOf(originX, (cellOf[node] ?? 0) % columns);
  const row = (node: number): number =>
    middleOf(originZ, Math.floor((cellOf[node] ?? 0) / columns));
  const heightOf = (node: number): number => heights[node] ?? 0;

  const squared = (node: number, { x, z }: Point): number =>
    (column(node) - x) * (column(node) - x) + (row(node) - z) * (row(node) - z);
  const within = (value: number, count: number): number => Math.max(0, Math.min(count - 1, value));

  // The search for the node that one place meets: what `meet` asks, and what `offer` has found.
  let grid: Grid;
  let place: Point;
  /** The height of the feet at the place. */
  let feet = 0;
  let part = ANY;
  let nearest = Infinity;
  let met = -1;
  /** The first ring about the place in which a free node of any height was seen, or -1. */
  let floor = -1;

  const wanted = (node: number): boolean =>
    grid.free[node] === 1 && (part === ANY || grid.parts[node] === part);

  /** Takes the node of the cell that the place leads straight to, when it is the nearest yet. */
  const offer = (cell: number): void => {
    let any = false;
    for (let node = cell; node >= 0 && !any; node = above[node] ?? -1) {
      any = wanted(node) && Math.abs(heightOf(node) - feet) <= CLIMB;
    }
    if (!any) return;
    const far = squared(cell, place);
    if (far >= nearest) return;
    const { x, z } = place;
    const body = grid.grown;
    const arrives = walk.to(body, grid.radius, x, z, feet, column(cell), row(cell));
    if (Number.isNaN(arrives)) return;
    const node = nodeAt(layers, cell, arrives);
    if (node < 0 || !wanted(node)) return;
    nearest = far;
    met = node;
  };

  /**
   * As `offer`, for a node that need not be led to: one within a step of the height of the place. It
   * is never one of a shut part. Of two as near, the one with the lower number
   * counts, but never before one that the place leads to, which is `led`.
   */
  const offerAny = (cell: number, led: number, ring: number): void => {
    for (let node = cell; node >= 0; node = above[node] ?? -1) {
      if (grid.free[node] !== 1 || grid.shut[grid.parts[node] ?? 0] === 1) continue;
      if (floor < 0) floor = ring;
      if (!withinStep(heightOf(node), feet)) continue;
      const far = squared(node, place);
      if (far > nearest || (far === nearest && (met === led || node > met))) continue;
      nearest = far;
      met = node;
    }
  };

  /**
   * Offers the cells outward from one, ring by ring of those about it, until no cell further out can
   * be as near as the nearest found. So a place where nobody can stand costs by how far the floor is
   * from it, not by how large the grid is.
   */
  const offerOutward = (atColumn: number, atRow: number): void => {
    const led = met;
    floor = -1;
    const rings = Math.max(atColumn, columns - 1 - atColumn, atRow, rows - 1 - atRow);
    for (let ring = 0; ring <= rings; ring += 1) {
      // Every cell of this ring and beyond is further from the place than this, with room to spare.
      const short = (ring - 1) * CELL;
      if (short > 0 && short * short > nearest) return;
      // There is floor about, and none of it at this height within reach.
      if (nearest === Infinity && floor >= 0 && (ring - floor) * CELL > SOUGHT) return;
      const last = Math.min(rows - 1, atRow + ring);
      for (let down = Math.max(0, atRow - ring); down <= last; down += 1) {
        // The first and last row of the ring are whole, the others only its two ends.
        const step = Math.abs(down - atRow) === ring ? 1 : 2 * ring;
        for (let across = atColumn - ring; across <= atColumn + ring; across += step) {
          if (across >= 0 && across < columns) offerAny(down * columns + across, led, ring);
        }
      }
    }
  };

  /**
   * Whether the last leg of a way, from the node to the place, is walked too. A step there and back
   * goes alike on the ground. Only onto a rim, where a body may hang though none walks there, does
   * the way not lead as the way from it does.
   */
  const comesTo = (node: number): boolean => {
    const { radius, grown } = grid;
    if (footingAt(world, radius, place, feet, footed) === 'ground') return true;
    const { x, z } = place;
    const arrives = walk.to(grown, radius, column(node), row(node), heightOf(node), x, z);
    return withinStep(arrives, feet);
  };

  /**
   * Writes into `end` the nearest free node that the place leads straight to, of the given part. A
   * place where the body cannot stand, or would burn, gets the nearest free node of all but the
   * shut parts at its height, when any part will do. Returns false when there is neither.
   */
  const meet = (on: Grid, at: Point, y: number, end: End, of: number): boolean => {
    grid = on;
    place = at;
    feet = y;
    part = of;
    nearest = Infinity;
    met = -1;
    const atColumn = within(Math.floor((at.x - originX) / CELL), columns);
    const atRow = within(Math.floor((at.z - originZ) / CELL), rows);
    // Its own cell first: it is mostly the answer, and then few others need a sweep.
    offer(atRow * columns + atColumn);
    for (let down = atRow - NEAR; down <= atRow + NEAR; down += 1) {
      for (let across = atColumn - NEAR; across <= atColumn + NEAR; across += 1) {
        if (down < 0 || down >= rows || across < 0 || across >= columns) continue;
        offer(down * columns + across);
      }
    }
    // Nothing leads into a fire, though it may be left straight.
    const burning = burns(at.x, at.z, at.x, at.z, y, on.grown.height, on.radius);
    end.joined = met >= 0 && !burning && (!end.last || comesTo(met));
    // Never of one part only: with nothing to lead there, that could be beyond a wall.
    stood.x = at.x;
    stood.y = y;
    stood.z = at.z;
    const stands = !burning && !world.sweep(on.grown, stood, stood, hit);
    if (!end.joined && of === ANY && !stands) offerOutward(atColumn, atRow);
    end.cell = met;
    return met >= 0;
  };

  /**
   * Meets both places with nodes that have a way between them. The nearest node of a place may lie
   * in a pocket: then that place takes a node of the other's part, and when both lie in pockets,
   * both take a node of the open floor.
   */
  const meetBoth = (on: Grid, a: Point, ay: number, b: Point, by: number): boolean => {
    if (!meet(on, a, ay, first, ANY) || !meet(on, b, by, second, ANY)) return false;
    const goalPart = on.parts[second.cell] ?? ANY;
    if (on.parts[first.cell] === goalPart) return true;
    if (meet(on, a, ay, first, goalPart)) return true;
    meet(on, a, ay, first, ANY);
    if (meet(on, b, by, second, on.parts[first.cell] ?? ANY)) return true;
    return meet(on, a, ay, first, on.open) && meet(on, b, by, second, on.open);
  };

  /** How many places the line holds. */
  let length = 0;
  const add = (x: number, y: number, z: number): void => {
    lineX[length] = x;
    lineY[length] = y;
    lineZ[length] = z;
    length += 1;
  };

  /**
   * Drops each place of the line whose neighbours see each other. What is left is where the line
   * bends round something.
   */
  const pull = ({ radius, roomy }: Grid): void => {
    let kept = 1;
    for (let next = 2; next < length; next += 1) {
      const fromX = lineX[kept - 1] ?? 0;
      const fromY = lineY[kept - 1] ?? 0;
      const fromZ = lineZ[kept - 1] ?? 0;
      const toX = lineX[next] ?? 0;
      const toZ = lineZ[next] ?? 0;
      const arrives = open(roomy, radius, fromX, fromZ, fromY, toX, toZ);
      if (Math.abs(arrives - (lineY[next] ?? 0)) <= TOUCH) continue;
      lineX[kept] = lineX[next - 1] ?? 0;
      lineY[kept] = lineY[next - 1] ?? 0;
      lineZ[kept] = lineZ[next - 1] ?? 0;
      kept += 1;
    }
    lineX[kept] = lineX[length - 1] ?? 0;
    lineY[kept] = lineY[length - 1] ?? 0;
    lineZ[kept] = lineZ[length - 1] ?? 0;
    length = kept + 1;
  };

  /** Whether the way goes straight on through the node at `at` of the nodes found. */
  const straightOn = (at: number, found: number): boolean => {
    if (at === 0 || at === found - 1) return false;
    const here = cellOf[cells[at] ?? 0] ?? 0;
    const before = cellOf[cells[at - 1] ?? 0] ?? 0;
    return here - before === (cellOf[cells[at + 1] ?? 0] ?? 0) - here;
  };

  const write = (out: Waypoint[], at: number, x: number, y: number, z: number): void => {
    const waypoint = out[at];
    if (!waypoint) {
      out[at] = { x, y, z };
      return;
    }
    waypoint.x = x;
    waypoint.y = y;
    waypoint.z = z;
  };

  const gridOfRadius = (radius: number): Grid | undefined => {
    // A loop, for a question makes nothing.
    for (let at = 0; at < grids.length; at += 1) {
      const one = grids[at];
      if (one?.radius === radius) return one;
    }
    return undefined;
  };
  const gridFor = (radius: number): Grid => {
    const one = gridOfRadius(radius);
    if (!one) throw new Error(`no paths were made for a radius of ${String(radius)}`);
    return one;
  };

  return {
    // Every height from the lower end to the upper: a way between them passes them all.
    untilFire(from, to, hit, radius) {
      const feet = Math.min(from.y, to.y);
      return untilFire(
        fires,
        from,
        to,
        hit,
        feet,
        sized(radius, Math.abs(from.y - to.y) + tallest),
      );
    },
    burnsAt(place: Point, radius: number): boolean {
      // A place in the air, such as that of a flame, counts as the floor below it.
      const under = world.ground(0, place);
      const feet = under > -Infinity ? under : place.y;
      return burns(place.x, place.z, place.x, place.z, feet, tallest, radius);
    },
    holds: (radius: number): boolean => gridOfRadius(radius) !== undefined,
    straight({ radius, height }: Body, from: Point, to: Point): boolean {
      swept.radius = radius + CLEARANCE;
      swept.height = height;
      const end = settled(radius, to, now);
      return withinStep(walkNow.to(swept, radius, from.x, from.z, from.y, to.x, to.z), end);
    },
    route(radius: number, from: Point, to: Point, out: Waypoint[]): number {
      const on = gridFor(radius);
      const start = settled(radius, from);
      const end = settled(radius, to);
      // One who is there already, and then the straight way.
      if (from.x === to.x && from.z === to.z && withinStep(start, end)) {
        write(out, 0, to.x, end, to.z);
        return 1;
      }
      const arrives = open(on.roomy, radius, from.x, from.z, start, to.x, to.z);
      if (withinStep(arrives, end)) {
        write(out, 0, to.x, arrives, to.z);
        return 1;
      }

      // The way is always worked out from the same end, so that the way back is the same way.
      const swapped =
        to.x < from.x || (to.x === from.x && (to.z < from.z || (to.z === from.z && end < start)));
      const a = swapped ? to : from;
      const b = swapped ? from : to;
      const ay = swapped ? end : start;
      const by = swapped ? start : end;
      first.last = swapped;
      second.last = !swapped;
      if (!meetBoth(on, a, ay, b, by)) return 0;
      const found = search(on.links, first.cell, second.cell, cells);
      if (found === 0) return 0;

      length = 0;
      if (first.joined) add(a.x, ay, a.z);
      for (let at = 0; at < found; at += 1) {
        const node = cells[at] ?? 0;
        // A straight run of cells is one straight leg, so only its ends can be where the way bends.
        if (!straightOn(at, found)) add(column(node), heightOf(node), row(node));
      }
      if (second.joined) add(b.x, by, b.z);
      if (length > 1) pull(on);

      // Read from the caller's end. What it stands on is no waypoint.
      let count = 0;
      let lastX = from.x;
      let lastY = start;
      let lastZ = from.z;
      for (let at = 0; at < length && count < WAYPOINTS; at += 1) {
        const index = swapped ? length - 1 - at : at;
        const x = lineX[index] ?? 0;
        const y = lineY[index] ?? 0;
        const z = lineZ[index] ?? 0;
        if (x === lastX && z === lastZ && withinStep(y, lastY)) continue;
        write(out, count, x, y, z);
        count += 1;
        lastX = x;
        lastY = y;
        lastZ = z;
      }
      // Nothing to walk: the body is at the end of the way, which is not the same as having none.
      if (count > 0) return count;
      write(out, 0, from.x, start, from.z);
      return 1;
    },
  };
}
