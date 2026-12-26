/**
 * The room and the plan of a finished layout: its cells and storeys counted from 0, its footprint
 * centred on the origin and the lowest floor at y = 0. A cell and a storey are moved by a whole
 * multiple of their sizes, which is exact where the sizes are whole metres.
 */
import type { DungeonKind, RoomBox, RoomLight, RoomPiece } from '@mastema/contracts';

import type { Board } from './board';
import { type Door, socketAt, type Spot } from './lattice';
import type { Dungeon, Position } from './plan';

const moved = ({ x, y, z }: Position, by: Position): Position => ({
  x: by.x + x,
  y: by.y + y,
  z: by.z + z,
});

/** How far into its cell the middle of a doorway on a side lies, along x and along z. */
const DOORWAY: Readonly<Record<Door['side'], { x: number; z: number }>> = {
  '-x': { x: 0, z: 0.5 },
  '+x': { x: 1, z: 0.5 },
  '-z': { x: 0.5, z: 0 },
  '+z': { x: 0.5, z: 1 },
};

export function emit(
  board: Board,
  kind: DungeonKind,
  version: number,
  seed: number,
  attempt: number,
  fallback: boolean,
): Dungeon {
  const least = (pick: (spot: Spot) => number): number =>
    Math.min(...board.placed.map(({ spot }) => pick(spot)));
  const low = {
    x: least(({ x }) => x),
    z: least(({ z }) => z),
    storey: least(({ storey }) => storey),
  };
  const half = {
    x:
      (Math.max(...board.placed.map(({ template, spot }) => spot.x + template.cells.x - low.x)) *
        kind.cell) /
      2,
    z:
      (Math.max(...board.placed.map(({ template, spot }) => spot.z + template.cells.z - low.z)) *
        kind.cell) /
      2,
  };
  /** Where a point of the lattice, in cells and storeys, lies in the room. */
  const metres = (x: number, storey: number, z: number): Position => ({
    x: (x - low.x) * kind.cell - half.x,
    y: (storey - low.storey) * kind.storey,
    z: (z - low.z) * kind.cell - half.z,
  });

  const boxes: RoomBox[] = [];
  const pieces: RoomPiece[] = [];
  const lights: RoomLight[] = [];
  const marks: Dungeon['plan']['marks'][number][] = [];

  board.placed.forEach(({ template, spot }, placed) => {
    const corner = metres(spot.x, spot.storey, spot.z);
    const plugs = board.freeDoors([placed]).map(({ end }) => socketAt(template, end.socket).plug);
    for (const { stone, centre, size } of [
      ...template.boxes,
      ...plugs.flatMap(({ boxes }) => boxes),
    ]) {
      boxes.push({ stone, centre: moved(centre, corner), size: { ...size } });
    }
    for (const piece of [...template.pieces, ...plugs.flatMap(({ pieces }) => pieces)]) {
      pieces.push({ ...piece, position: moved(piece.position, corner) });
    }
    for (const light of template.lights) {
      lights.push({
        ...light,
        position: moved(light.position, corner),
        towards: light.towards && moved(light.towards, corner),
      });
    }
    for (const { mark, position } of template.marks) {
      marks.push({ mark, placed, position: moved(position, corner) });
    }
  });

  return {
    room: {
      id: `${kind.id}-${String(seed)}`,
      atmosphere: kind.atmosphere,
      boxes,
      pieces,
      lights,
      spawns: [],
    },
    plan: {
      version,
      seed,
      attempt,
      fallback,
      templates: board.placed.map(({ template, part, spot }) => ({
        template: template.id,
        part,
        cell: { x: spot.x - low.x, z: spot.z - low.z },
        storey: spot.storey - low.storey,
      })),
      beforeExit: board.beforeExit(),
      joins: board.joins.map(([a, b]) => {
        const { x, z, storey, side } = board.doorOf(a);
        return { ends: [a, b], at: metres(x + DOORWAY[side].x, storey, z + DOORWAY[side].z) };
      }),
      marks,
    },
  };
}
