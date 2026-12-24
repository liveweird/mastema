// What of a room is solid: its own boxes, and those of the pieces it is built from. No engine
// here, and no import of a value: `scripts/physics-probe.mjs` loads it in plain Node.
import type { Piece, PieceBox, Room, RoomBox, RoomPiece } from '@mastema/contracts';

/** What a quarter turn is to a point: from +x to +z, as a character's facing is counted. */
const TURNED: Readonly<
  Record<RoomPiece['turn'], (x: number, z: number) => readonly [x: number, z: number]>
> = {
  0: (x, z) => [x, z],
  90: (x, z) => [-z, x],
  180: (x, z) => [-x, -z],
  270: (x, z) => [z, -x],
};

/** A box of a room. */
export interface SolidBox extends RoomBox {
  /** Whether a model fills it. Only the box of a piece says so: a model draws no other. */
  readonly filled?: boolean;
}

/** A box of a piece, where the piece stands. The model draws it, so the box itself is not drawn. */
function placed({ centre, size, filled }: PieceBox, { position, turn }: RoomPiece): SolidBox {
  const [x, z] = TURNED[turn](centre.x, centre.z);
  // A quarter turn lays the length along x along z, and the other way round.
  const across = turn === 90 || turn === 270;
  return {
    stone: 'none',
    centre: { x: position.x + x, y: position.y + centre.y, z: position.z + z },
    size: { x: across ? size.z : size.x, y: size.y, z: across ? size.x : size.z },
    filled,
  };
}

/**
 * Every solid box of a room: its own, then those of its pieces, in the order of the pieces. The
 * world, the shadows and the tests all ask here, and never read `boxes` of the room alone.
 */
export function boxesOf(
  { boxes, pieces: standing }: Room,
  pieces: Readonly<Record<string, Piece>>,
): readonly SolidBox[] {
  return [
    ...boxes,
    ...standing.flatMap((piece) => {
      const found = pieces[piece.piece];
      if (!found) throw new Error(`content/ has no piece '${piece.piece}'`);
      return found.boxes.map((box) => placed(box, piece));
    }),
  ];
}
