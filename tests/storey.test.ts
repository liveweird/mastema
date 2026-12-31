// The pieces of a storey (docs/milestones/m4-rooms.md, section 3.1): what templates are built from.
// Their models are held to their boxes by `pieces-fit.test.ts`.
import type { RoomBox, RoomPiece } from '@mastema/contracts';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, CHARACTERS, entry, PIECES, ROOMS } from '../apps/game/src/content';
import { boxesOf } from '../apps/game/src/world/pieces';
import { bottom, joined, loosePairs, top } from '../apps/game/test/room-rules';
import { tooSteep, treadsOf } from '../apps/game/test/shape-rules';
import { heightsOf, walkedFrom } from '../apps/game/test/standing';

const WALLS = ['storey-wall-a', 'storey-wall-b', 'storey-wall-c', 'storey-loculus'];
const LOW_WALLS = ['storey-low-a', 'storey-low-b'];
const FLIGHTS = ['stair-flight-1', 'stair-flight-2', 'stair-flight-3', 'stair-flight-4'];

const placed = (piece: string, x: number, z: number, turn: RoomPiece['turn'] = 0): RoomPiece => ({
  piece,
  position: { x, y: 0, z },
  turn,
});
const boxesAt = (...pieces: RoomPiece[]): readonly RoomBox[] =>
  boxesOf({ ...entry(ROOMS, 'torch-room'), boxes: [], pieces: [...pieces] }, PIECES, BURNABLES);

/** The size of a piece's one box, and where it begins and ends above its floor. */
function shapeOf(piece: string) {
  const [box, ...more] = entry(PIECES, piece).boxes;
  if (!box || more.length > 0) throw new Error(`'${piece}' has not one box`);
  const { centre, size } = box;
  return {
    x: size.x,
    z: size.z,
    from: centre.y - size.y / 2,
    to: centre.y + size.y / 2,
    middle: [centre.x, centre.z],
  };
}

describe.each([
  { what: 'a wall of a storey', ids: WALLS, x: 2.1, z: 1, to: 2.65 },
  { what: 'the corner of a storey', ids: ['storey-corner'], x: 1.1, z: 1.1, to: 2.65 },
  { what: 'a low wall of a storey', ids: LOW_WALLS, x: 2.1, z: 1, to: 1 },
  { what: 'the low corner', ids: ['storey-low-corner'], x: 1.1, z: 1.1, to: 1 },
])('$what', ({ ids, x, z, to }) => {
  it.each(ids)('%s is one box from 0.3 m below its floor, about its middle', (id) => {
    const shape = shapeOf(id);

    expect(shape.x).toBeCloseTo(x, 9);
    expect(shape.z).toBeCloseTo(z, 9);
    expect(shape.from).toBeCloseTo(-0.3, 9);
    expect(shape.to).toBeCloseTo(to, 9);
    expect(shape.middle).toEqual([0, 0]);
  });

  it.each(ids)('%s may fade', (id) => {
    expect(entry(PIECES, id).fades).toBe(true);
  });
});

describe('modules of 2 m', () => {
  it.each([WALLS, LOW_WALLS])('%s overlap their neighbours, whichever way they are', (...ids) => {
    for (const first of ids) {
      for (const second of ids) {
        expect(loosePairs(boxesAt(placed(first, 0, 0), placed(second, 2, 0, 180)))).toEqual([]);
        const [a, b] = boxesAt(placed(first, 0, 0, 90), placed(second, 0, 2, 270));
        expect(a && b && joined(a, b), `${first}, ${second}`).toBe(true);
      }
    }
  });

  // As a template places them (section 3.2): the walls 0.45 m and the corner 0.5 m inside the border.
  it.each([
    ['storey-corner', 'storey-wall-a'],
    ['storey-low-corner', 'storey-low-a'],
  ])('%s joins the end of both its walls', (corner, wall) => {
    const [block, along, across] = boxesAt(
      placed(corner, 0.5, 0.5),
      placed(wall, 2, 0.45),
      placed(wall, 0.45, 2, 90),
    );
    if (!block || !along || !across) throw new Error('Three pieces have three boxes');

    expect(joined(block, along)).toBe(true);
    expect(joined(block, across)).toBe(true);
  });
});

/**
 * A stair of the four flights that goes down towards +x, or turned towards +z, from 3 m to 0 on
 * 7.2 m. The first flight ends at 0 along that way.
 */
const stair = (turn: 0 | 90): readonly RoomPiece[] =>
  FLIGHTS.map((id, i) => {
    const at = -0.9 - 1.8 * i;
    return turn === 0 ? placed(id, at, 0, turn) : placed(id, 0, at, turn);
  });

describe('the flights of a stair', () => {
  it.each(FLIGHTS.map((id, i) => [id, i] as const))(
    '%s has six treads, each solid from below the floor, 0.75 m up',
    (id, i) => {
      const boxes = boxesAt(placed(id, 0, 0));
      const tops = boxes.map(top).sort((a, b) => a - b);

      expect(boxes).toHaveLength(6);
      for (const box of boxes) {
        expect(bottom(box)).toBeCloseTo(-0.3, 9);
        expect(box.size.z).toBeCloseTo(2.2, 9);
        expect(box.size.x).toBeCloseTo(0.35, 9);
      }
      tops.forEach((height, tread) => {
        expect(height).toBeCloseTo(0.75 * i + 0.125 * (tread + 1), 9);
      });
      expect(entry(PIECES, id).fades).toBe(false);
    },
  );

  it.each([0, 90] as const)('make 24 treads of 0.125 m on 0.3 m, turned %i degrees', (turn) => {
    const boxes = boxesAt(...stair(turn));
    const treads = treadsOf(boxes);

    expect(boxes).toHaveLength(24);
    expect(loosePairs(boxes)).toEqual([]);
    // Each pair of neighbours, found once.
    expect(treads).toHaveLength(23);
    for (const { rise, run } of treads) {
      expect(rise).toBeCloseTo(0.125, 9);
      expect(run).toBeCloseTo(0.3, 9);
    }
    expect(tooSteep(boxes)).toEqual([]);
    expect(Math.max(...boxes.map(top))).toBeCloseTo(3, 9);
  });

  it.each(Object.values(CHARACTERS))('let the $id walk from 0 up to 3 m', (character) => {
    const floor: RoomBox = {
      stone: 'floor',
      centre: { x: -3, y: -0.15, z: 0 },
      size: { x: 12, y: 0.3, z: 4 },
    };
    const world = new FakeWorld([floor, ...boxesAt(...stair(0))]);
    const reached = walkedFrom(world, character, [{ x: 1, y: 0, z: 0 }]);

    expect(heightsOf(reached)).toEqual(Array.from({ length: 25 }, (_, i) => i * 0.125));
  });
});
