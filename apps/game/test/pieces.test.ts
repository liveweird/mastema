import type { Piece, Room, RoomPiece } from '@mastema/contracts';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, PIECES, ROOMS } from '../src/content';
import { boxesOf } from '../src/world/pieces';

const room = entry(ROOMS, 'torch-room');

/** A piece whose one box is off its middle, so that every turn puts it somewhere else. */
const STEP: Piece = {
  id: 'step',
  model: 'pieces/step.glb',
  fades: false,
  boxes: [{ centre: { x: 1, y: 0.5, z: 0.25 }, size: { x: 2, y: 1, z: 0.5 }, filled: true }],
};

function placed(...pieces: RoomPiece[]): Room {
  return { ...room, boxes: [], pieces };
}

const at = (turn: RoomPiece['turn']): RoomPiece => ({
  piece: 'step',
  position: { x: 10, y: 2, z: 20 },
  turn,
});

describe('the boxes of a room', () => {
  it('are its own when it has no pieces', () => {
    expect(room.pieces).toEqual([]);
    expect(boxesOf(room, PIECES, BURNABLES)).toEqual(room.boxes);
  });

  it('are its own and then those of its pieces, which draw themselves', () => {
    const both = boxesOf({ ...room, pieces: [at(0), at(0)] }, { step: STEP });

    expect(both.slice(0, room.boxes.length)).toEqual(room.boxes);
    expect(both.slice(room.boxes.length).map(({ stone }) => stone)).toEqual(['none', 'none']);
  });

  it('stand where the piece stands, turned as it is', () => {
    const boxAt = (turn: RoomPiece['turn']) => boxesOf(placed(at(turn)), { step: STEP })[0];

    expect(boxAt(0)).toEqual({
      stone: 'none',
      centre: { x: 11, y: 2.5, z: 20.25 },
      size: { x: 2, y: 1, z: 0.5 },
      filled: true,
    });
    // As a character's facing: a quarter turn takes +x to +z, and swaps the two lengths.
    expect(boxAt(90)).toEqual({
      stone: 'none',
      centre: { x: 9.75, y: 2.5, z: 21 },
      size: { x: 0.5, y: 1, z: 2 },
      filled: true,
    });
    expect(boxAt(180)).toMatchObject({
      centre: { x: 9, y: 2.5, z: 19.75 },
      size: { x: 2, y: 1, z: 0.5 },
    });
    expect(boxAt(270)).toMatchObject({
      centre: { x: 10.25, y: 2.5, z: 19 },
      size: { x: 0.5, y: 1, z: 2 },
    });
  });

  it('leave the piece in content as it was', () => {
    const before = structuredClone(STEP);
    boxesOf(placed(at(90)), { step: STEP });

    expect(STEP).toEqual(before);
  });

  it('block sight wherever the piece is turned', () => {
    // The wall of 2 m by 1 m by 4 m: across x as it is, across z after a quarter turn.
    const wall = (turn: RoomPiece['turn']) =>
      new FakeWorld(
        boxesOf(
          placed({ piece: 'wall-a', position: { x: 0, y: 0, z: 0 }, turn }),
          PIECES,
          BURNABLES,
        ),
      );
    const beside = [
      { x: 0.8, y: 1, z: -2 },
      { x: 0.8, y: 1, z: 2 },
    ] as const;

    expect(wall(0).lineOfSight(...beside)).toBe(false);
    expect(wall(90).lineOfSight(...beside)).toBe(true);
  });

  it('refuse a piece that content does not have', () => {
    expect(() => boxesOf(placed(at(0)), {})).toThrow("content/ has no piece 'step'");
  });
});
