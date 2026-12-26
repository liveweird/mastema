/**
 * The room and the plan of a finished layout: its cells and storeys counted from 0, its footprint
 * centred on the origin and the lowest floor at y = 0. A cell and a storey are moved by a whole
 * multiple of their sizes, which is exact where the sizes are whole metres.
 */
import type {
  DungeonKind,
  RoomArea,
  RoomBox,
  RoomDoorway,
  RoomLight,
  RoomPiece,
  Template,
} from '@mastema/contracts';

import type { Board } from './board';
import { type Door, socketAt, type Spot } from './lattice';
import type { Dungeon, JoinEnd, Position } from './plan';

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

/**
 * A template to the ear: its footprint, from the lowest bottom of its boxes to a storey over its
 * highest floor.
 */
function areaOf(
  { cells, rise, boxes }: Template,
  corner: Position,
  { cell, storey }: DungeonKind,
): RoomArea {
  const low = Math.min(0, ...boxes.map(({ centre, size }) => centre.y - size.y / 2));
  const high = (rise + 1) * storey;
  const size = { x: cells.x * cell, y: high - low, z: cells.z * cell };
  return { centre: moved({ x: size.x / 2, y: (low + high) / 2, z: size.z / 2 }, corner), size };
}

/**
 * The doorway of a join: the box of the plug of whichever of its sockets faces -x or -z, which lies
 * in a full wall towards the camera. It has a door where the kind names the part of either side. No
 * chance is drawn.
 */
function doorwayOf(
  board: Board,
  [a, b]: readonly [JoinEnd, JoinEnd],
  cornerOf: (spot: Spot) => Position,
  { doors }: DungeonKind,
): RoomDoorway {
  const { placed, socket } = board.doorOf(a).side.startsWith('-') ? a : b;
  const { template, spot } = board.get(placed);
  const [box] = socketAt(template, socket).plug.boxes;
  if (!box) throw new Error(`a plug of ${template.id} has no box to be a doorway`);
  const named = [a, b].some((end) => doors.into.includes(board.get(end.placed).part));
  return {
    centre: moved(box.centre, cornerOf(spot)),
    size: { ...box.size },
    between: [a.placed, b.placed],
    door: named ? 'shut' : 'none',
  };
}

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

  const cornerOf = (spot: Spot): Position => metres(spot.x, spot.storey, spot.z);

  const boxes: RoomBox[] = [];
  const pieces: RoomPiece[] = [];
  const lights: RoomLight[] = [];
  const marks: Dungeon['plan']['marks'][number][] = [];
  const areas: RoomArea[] = [];

  board.placed.forEach(({ template, spot }, placed) => {
    const corner = cornerOf(spot);
    areas.push(areaOf(template, corner, kind));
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
      areas,
      doorways: board.joins.map((join) => doorwayOf(board, join, cornerOf, kind)),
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
