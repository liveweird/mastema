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

import { bearTorches } from './bear';
import type { Board } from './board';
import { burning, dress } from './dress';
import { fill } from './fill';
import { layDrops, layFinds } from './finds';
import { type Door, socketAt, type Spot } from './lattice';
import type { Dungeon, JoinEnd, Position } from './plan';
import { hangOverThings, hangWebs, type Thing } from './webs';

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

/** A light of a template, in the room. */
const lightIn = (light: RoomLight, corner: Position): RoomLight => ({
  ...light,
  position: moved(light.position, corner),
  towards: light.towards && moved(light.towards, corner),
});

/**
 * How far under a floor an area begins, and ends under the floor above it, in metres: the depth that
 * no box of a template goes below (`tests/templates.test.ts`), so that the areas of two templates
 * touch where one lies straight over the other.
 */
const UNDER = 0.3;

/**
 * A template to the ear: its footprint, from under its lowest floor to under the floor above its
 * highest.
 */
function areaOf(
  { cells, rise }: Template,
  corner: Position,
  { cell, storey }: DungeonKind,
): RoomArea {
  const low = -UNDER;
  const high = (rise + 1) * storey - UNDER;
  const size = { x: cells.x * cell, y: high - low, z: cells.z * cell };
  return { centre: moved({ x: size.x / 2, y: (low + high) / 2, z: size.z / 2 }, corner), size };
}

/**
 * The doorway of a join: what whichever of its sockets faces -x or -z states, the side of the full
 * wall. It has a door where the kind names the part of either side. No chance is drawn.
 */
function doorwayOf(
  board: Board,
  [a, b]: readonly [JoinEnd, JoinEnd],
  cornerOf: (spot: Spot) => Position,
  { doors }: DungeonKind,
): RoomDoorway {
  const { placed, socket } = board.doorOf(a).side.startsWith('-') ? a : b;
  const { template, spot } = board.get(placed);
  const { doorway } = socketAt(template, socket);
  if (!doorway) throw new Error(`a socket of ${template.id} states no doorway`);
  const named = [a, b].some((end) => doors.into.includes(board.get(end.placed).part));
  return {
    centre: moved(doorway.centre, cornerOf(spot)),
    size: { ...doorway.size },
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
  /** What a web can hang over, in the order of the templates and in each its treasures first. */
  const things: Thing[] = [];
  let treasures = 0;

  const dressing = dress(board, kind, seed, attempt);
  board.placed.forEach(({ template: own, spot }, placed) => {
    const pyre = dressing.pyres.get(placed);
    const template = pyre ? burning(own, pyre) : own;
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
    for (const { mark, position } of template.marks) {
      marks.push({ mark, placed, position: moved(position, corner) });
      // Its place among the treasures of the room, which are those marks in their order.
      if (mark === 'treasure') things.push({ placed, over: 'treasure', thing: treasures++ });
    }
    for (const light of template.lights) {
      if (!light.lit) things.push({ placed, over: 'light', thing: lights.length });
      lights.push(lightIn(light, corner));
    }
  });

  const joins = board.joins.map(([a, b]) => {
    const { x, z, storey, side } = board.doorOf(a);
    return {
      ends: [a, b] as const,
      at: metres(x + DOORWAY[side].x, storey, z + DOORWAY[side].z),
    };
  });
  const { spawns, fights, worths } = fill({ board, cornerOf, joins }, kind, seed, attempt);
  // What is drawn goes after all that the templates have, so that no index moves. Only a pyre has
  // the places of the fire that it burns instead of (`burning`).
  lights.push(
    ...dressing.lights.map(({ of, spot }) => lightIn(of, cornerOf(spot))),
    // Last of all, so that who bears a torch moves no other light.
    ...bearTorches({ board, spawns, fights }, kind, seed, attempt),
  );
  pieces.push(
    ...dressing.pieces.map(({ of, spot }) => ({
      ...of,
      position: moved(of.position, cornerOf(spot)),
    })),
  );

  return {
    room: {
      id: `${kind.id}-${String(seed)}`,
      atmosphere: kind.atmosphere,
      boxes,
      pieces,
      lights,
      spawns,
      areas,
      doorways: hangWebs(
        board,
        board.joins.map((join) => doorwayOf(board, join, cornerOf, kind)),
        kind,
        seed,
        attempt,
      ),
      // Whose way out the mark `exit` is, the game says, which puts the player in.
      exits: [],
      treasures: marks
        .filter(({ mark }) => mark === 'treasure')
        .map(({ position, placed }) => ({ position, worth: worths.get(placed) ?? 0 })),
      finds: [
        ...layFinds(board, marks, kind, seed, attempt),
        ...layDrops(spawns, kind, seed, attempt),
      ],
      burnables: dressing.piles.flatMap(({ of, spot }) =>
        of.map((thing) => ({ ...thing, position: moved(thing.position, cornerOf(spot)) })),
      ),
      webs: hangOverThings(board, things, kind, seed, attempt),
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
      joins,
      marks,
      fights,
    },
  };
}
