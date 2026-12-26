// The rule that no piece floats, where a piece stands on another. What it says of content is asked by
// content-invariants.test.ts and the proof of the dungeons.
import type { Room, RoomBox, RoomPiece } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { entry, ROOMS } from '../src/content';
import { piecesFloating } from './shape-rules';

/** A floor with its top at 0. */
const floor: RoomBox = {
  stone: 'floor',
  centre: { x: 0, y: -0.15, z: 0 },
  size: { x: 20, y: 0.3, z: 20 },
};
/** A wall of a storey is 2.95 m high from 0.3 m below where it stands. */
const wall = (y: number): RoomPiece => ({
  piece: 'storey-wall-a',
  position: { x: 0, y, z: 0 },
  turn: 0,
});
const floatingOf = (...pieces: RoomPiece[]): string[] => {
  const room: Room = { ...entry(ROOMS, 'torch-room'), boxes: [floor], pieces };
  return piecesFloating(room, [floor]);
};

describe('a piece that floats', () => {
  it('is none that reaches into a floor, or into a piece that stands', () => {
    expect(floatingOf(wall(0))).toEqual([]);
    // A wall of a stair stands higher than the floor, on what stands under it.
    expect(floatingOf(wall(2.5), wall(0))).toEqual([]);
    expect(floatingOf(wall(5), wall(2.5), wall(0))).toEqual([]);
  });

  it('is one that reaches neither', () => {
    expect(floatingOf(wall(2.5))).toHaveLength(1);
    // Two that hold each other and nothing else.
    expect(floatingOf(wall(5), wall(2.5))).toHaveLength(2);
    // Touching is not reaching in.
    expect(floatingOf(wall(2.95), wall(0))).toHaveLength(1);
  });

  it('is one that reaches into a standing piece from the side only', () => {
    // A brazier in the air, whose bowl reaches 5 cm into the face of a wall.
    const beside: RoomPiece = { piece: 'brazier', position: { x: 0, y: 1, z: 0.85 }, turn: 0 };

    expect(floatingOf(wall(0), beside)).toEqual([expect.stringContaining('brazier')]);
  });
});
