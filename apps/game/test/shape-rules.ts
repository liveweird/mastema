// The rules of a room's shape, which the content test asks of every room of content and the proof of
// the dungeons (tests/proof/) of the rooms that the seeds give. A doorway's rules are in
// `room-rules.ts`.
import { CLEARANCE, createNear, footingAt, type IWorldQuery, type Point, STEP } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import type { Room, RoomBox } from '@mastema/contracts';

import { CHARACTERS } from '../src/content';
import { bottom, distanceTo, joined, ROUNDING, solid, top } from './room-rules';
import { walkedFrom } from './standing';

/** Those of these boxes that neither reach into the floor nor hang on one that does. */
export function floating(boxes: readonly RoomBox[], floors: readonly RoomBox[]): RoomBox[] {
  let held = floors;
  let left = [...boxes];
  while (held.length > 0) {
    const next = left.filter((box) => held.some((other) => joined(box, other)));
    left = left.filter((box) => !next.includes(box));
    held = next;
  }
  return left;
}

/** The whole steps of `by` from `from` up to and with `to`. */
export function steps(from: number, to: number, by: number): number[] {
  return Array.from(
    { length: Math.floor((to - from) / by + ROUNDING) + 1 },
    (_, i) => from + i * by,
  );
}

/** The body that gets to the most places: it fits wherever another does. */
const SMALLEST = Object.values(CHARACTERS).reduce((a, b) => (b.radius < a.radius ? b : a));
const WIDEST = Math.max(...Object.values(CHARACTERS).map(({ radius }) => radius));

/**
 * Where the smallest body gets to from the places of `from`, which are those of the room's spawns
 * unless others are named. In a room without any it starts from all over its floor.
 */
export function stoodIn(
  room: Room,
  world: IWorldQuery,
  from: readonly Point[] = room.spawns.map(({ position }) => position),
): Point[] {
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };
  const swept = { radius: SMALLEST.radius + CLEARANCE, height: SMALLEST.height };
  const onTheFloor = steps(-12, 12, 1)
    .flatMap((x) => steps(-12, 12, 1).map((z) => ({ x, y: 0, z })))
    .filter((place) => world.ground(0, place) === 0 && !world.sweep(swept, place, place, hit));
  return walkedFrom(world, SMALLEST, from.length > 0 ? from : onTheFloor);
}

/**
 * The boxes of a room's own that a body stands on: a floor is any top that is stood on, at whatever
 * height.
 */
export function floorsOf(room: Room, stood: readonly Point[]): RoomBox[] {
  const near = createNear(room.boxes);
  const floors = new Set<number>();
  for (const place of stood) {
    const count = near.find(place, place, CLEARANCE);
    for (let one = 0; one < count; one += 1) {
      const at = near.found[one] ?? 0;
      const box = room.boxes[at];
      if (box && Math.abs(place.y - top(box)) < ROUNDING && distanceTo(box, place) <= ROUNDING) {
        floors.add(at);
      }
    }
  }
  return room.boxes.filter((_, at) => floors.has(at));
}

/**
 * The boxes of a room's own that are no floor and reach into none. With `piecesFloating` this is that
 * nothing floats: a walk goes only where a box is under the body, and every other box holds on to such
 * a floor. A raised floor needs nothing beneath it.
 */
export function ownFloating(room: Room, floors: readonly RoomBox[]): RoomBox[] {
  const stoodOn = new Set(floors);
  return room.boxes.filter(
    (box) => !stoodOn.has(box) && !floors.some((floor) => joined(box, floor)),
  );
}

/** How far over the foot of a box what holds it may end, in metres. */
const NEAR_THE_FOOT = 0.5;

/**
 * Whether a box of a piece that stands holds another from below: it reaches into it, and ends at or
 * near its foot. So the flights of a stair hold the walls beside them.
 */
const holds = (support: RoomBox, box: RoomBox): boolean =>
  joined(box, support) && top(support) <= bottom(box) + NEAR_THE_FOOT;

/**
 * The pieces whose boxes do not hold together, or reach neither into a floor nor from below into a
 * piece that stands, by their names. A wall of a stair stands higher than any floor, on what reaches
 * into its foot. What only touches the side of a taller piece hangs in the air.
 */
export function piecesFloating(room: Room, floors: readonly RoomBox[]): string[] {
  let left = room.pieces.map((piece) => ({
    piece,
    boxes: solid({ ...room, boxes: [], pieces: [piece] }),
  }));
  const standing: RoomBox[] = [];
  for (;;) {
    const held = left.filter(({ boxes }) => {
      const onPieces = boxes.filter((box) => standing.some((support) => holds(support, box)));
      return floating(boxes, [...floors, ...onPieces]).length === 0;
    });
    if (held.length === 0) break;
    left = left.filter((each) => !held.includes(each));
    standing.push(...held.flatMap(({ boxes }) => boxes));
  }
  return left.map(({ piece }) => `${piece.piece} at ${JSON.stringify(piece.position)}`);
}

/** Whether two boxes are alike along an axis: as long, and in the same place. */
const alike = (a: RoomBox, b: RoomBox, axis: 'x' | 'z'): boolean =>
  Math.abs(a.centre[axis] - b.centre[axis]) < ROUNDING &&
  Math.abs(a.size[axis] - b.size[axis]) < ROUNDING;

/**
 * The treads of the stairs, as the rise and the run from each to the next: two boxes that meet,
 * alike across the way that the stair goes and as long along it, the second a step or less higher.
 */
export function treadsOf(boxes: readonly RoomBox[]): { rise: number; run: number }[] {
  return boxes.flatMap((low) =>
    boxes.flatMap((high) =>
      (['x', 'z'] as const).flatMap((along) => {
        const across = along === 'x' ? 'z' : 'x';
        const rise = top(high) - top(low);
        const run = Math.abs(high.centre[along] - low.centre[along]);
        const next =
          alike(low, high, across) &&
          Math.abs(low.size[along] - high.size[along]) < ROUNDING &&
          run > ROUNDING &&
          run < low.size[along] &&
          rise > ROUNDING &&
          rise <= STEP + ROUNDING;
        return next ? [{ rise, run }] : [];
      }),
    ),
  );
}

/** Those treads that a body of some size cannot climb (decision 11 of docs/milestones/m4.md). */
export const tooSteep = (boxes: readonly RoomBox[]): { rise: number; run: number }[] =>
  treadsOf(boxes).filter(
    ({ rise, run }) => Math.floor(STEP / rise + ROUNDING) * run < WIDEST + CLEARANCE - ROUNDING,
  );

/** The narrowest that a gap in a floor may be, in metres. */
const SLIT = 0.5;

/** The places along an axis where a box begins or ends. Between two of them nothing changes. */
const facesOf = (boxes: readonly RoomBox[], axis: 'x' | 'z'): number[] =>
  [
    ...new Set(
      boxes.flatMap(({ centre, size }) => [
        centre[axis] - size[axis] / 2,
        centre[axis] + size[axis] / 2,
      ]),
    ),
  ].sort((a, b) => a - b);

/**
 * The gaps narrower than `SLIT` between two places of a floor that are within a step of each other,
 * along x and along z. `stood` are the heights of the floors. Higher than a step is a wall, not a gap.
 * It asks at each height, so that a floor overhead hides no gap in the floor under it: what begins
 * over the head of the smallest body that stands at that height is not there.
 */
export function slitsOf(boxes: readonly RoomBox[], stood: readonly number[]): string[] {
  const slits = new Set<string>();
  for (const height of stood) {
    const under = boxes.filter((box) => bottom(box) < height + SMALLEST.height);
    for (const slit of slitsUnder(under, stood)) slits.add(slit);
  }
  return [...slits];
}

/** The gaps by the highest top over each place. */
function slitsUnder(boxes: readonly RoomBox[], stood: readonly number[]): Set<string> {
  const world = new FakeWorld(boxes);
  const stands = { y: 0 };
  const slits = new Set<string>();
  for (const [along, across] of [
    ['x', 'z'],
    ['z', 'x'],
  ] as const) {
    const cells = facesOf(boxes, along);
    const lines = facesOf(boxes, across);
    for (let line = 1; line < lines.length; line += 1) {
      const beside = ((lines[line - 1] ?? 0) + (lines[line] ?? 0)) / 2;
      /** The height of the floor that was last passed over, and how wide the gap after it is. */
      let floor: number | null = null;
      let gap = 0;
      for (let cell = 1; cell < cells.length; cell += 1) {
        const [start = 0, end = 0] = [cells[cell - 1], cells[cell]];
        const place = { x: 0, y: floor ?? 0, z: 0 };
        place[along] = (start + end) / 2;
        place[across] = beside;
        // The highest top over the place, however high.
        const highest = world.ground(0, { ...place, y: Number.MAX_VALUE });
        if (floor !== null && highest <= world.ground(0, place) + ROUNDING) {
          if (footingAt(world, 0, place, floor, stands) !== 'ground') {
            gap += end - start;
            continue;
          }
          if (gap > 0 && gap < SLIT - ROUNDING) {
            slits.add(
              `along ${along} at ${across} = ${beside.toFixed(2)}, up to ${start.toFixed(2)}`,
            );
          }
        }
        floor = stood.includes(Math.round(highest * 1000) / 1000 + 0) ? highest : null;
        gap = 0;
      }
    }
  }
  return slits;
}
