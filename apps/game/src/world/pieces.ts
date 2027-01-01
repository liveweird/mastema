// What of a room is solid: its own boxes, and those of the pieces it is built from. No engine
// here, and no import of a value: `scripts/physics-probe.mjs` loads it in plain Node.
import type { Burnable, Piece, PieceBox, Room, RoomBox, RoomPiece } from '@mastema/contracts';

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

/** The solid boxes of one piece where it stands. It throws for a piece that there is not. */
export function boxesOfPiece(
  standing: RoomPiece,
  pieces: Readonly<Record<string, Piece>>,
): SolidBox[] {
  const found = pieces[standing.piece];
  if (!found) throw new Error(`content/ has no piece '${standing.piece}'`);
  return found.boxes.map((box) => placed(box, standing));
}

/** How high a piece stands over its foot, and half as wide as its widest box is, in metres. */
export function sizeOfPiece(
  piece: string,
  pieces: Readonly<Record<string, Piece>>,
): { readonly height: number; readonly radius: number } {
  const boxes = boxesOfPiece({ piece, position: { x: 0, y: 0, z: 0 }, turn: 0 }, pieces);
  return {
    height: Math.max(...boxes.map(({ centre, size }) => centre.y + size.y / 2)),
    radius: Math.max(...boxes.flatMap(({ size }) => [size.x, size.z])) / 2,
  };
}

/** The things that burn in a room as pieces that stand in it, by the pieces of their kinds. */
export function burnablePiecesOf(
  { burnables }: Pick<Room, 'burnables'>,
  kinds: Readonly<Record<string, Burnable>>,
): RoomPiece[] {
  return burnables.map(({ kind, position, turn }) => {
    const found = kinds[kind];
    if (!found) throw new Error(`content/ has no thing that burns '${kind}'`);
    return { piece: found.piece, position, turn };
  });
}

/**
 * Every box of a room that is solid as a run in it begins: its own, then those of its pieces, in the
 * order of the pieces, and last those of its things that burn. The shadows and the tests ask here, and
 * never read `boxes` of the room alone. The world of a run takes `worldBoxesOf`. `burnables` is asked
 * for only by a room that has such things.
 */
export function boxesOf(
  room: Room,
  pieces: Readonly<Record<string, Piece>>,
  burnables: Readonly<Record<string, Burnable>> = {},
): readonly SolidBox[] {
  return [
    ...room.boxes,
    ...[...room.pieces, ...burnablePiecesOf(room, burnables)].flatMap((piece) =>
      boxesOfPiece(piece, pieces),
    ),
  ];
}

/**
 * The boxes of the world of a run in a room: those of `boxesOf` but for the things that leave remains.
 * Their boxes go with them (`solid`, duel.ts), and the simulation takes them away once one is burnt.
 */
export function worldBoxesOf(
  room: Room,
  pieces: Readonly<Record<string, Piece>>,
  burnables: Readonly<Record<string, Burnable>> = {},
): readonly SolidBox[] {
  const stays = room.burnables.filter(({ kind }) => {
    const found = burnables[kind];
    return found?.remains === null || found?.remains === undefined;
  });
  return boxesOf({ ...room, burnables: stays }, pieces, burnables);
}
