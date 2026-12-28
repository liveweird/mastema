/**
 * Who stands in a dungeon (docs/milestones/m4-filling.md): the groups that the kind puts into its
 * halls and its side rooms. It is drawn after the layout, from a stream of chance of its own, so a
 * change of the table moves no layout. The row of a side room says too what its treasure is worth.
 */
import type { DungeonGroup, DungeonKind, Spawn, Template, TemplateMark } from '@mastema/contracts';

import type { Board, Placed } from './board';
import { between, shuffled, streamSeed } from './chance';
import type { Spot } from './lattice';
import type { Join, PlanFight, Position } from './plan';
import { createRng, type Rng } from './rng';

/** Which of the streams of an attempt the filling draws from. */
const FILL = 0x46494c4c;

/** The tangent of 22.5 degrees, half of an eighth of a turn. */
const HALF_EIGHTH = Math.SQRT2 - 1;

/** The eight directions, in degrees from +x to +z: a row for −z, for neither and for +z. */
const EIGHTHS = [
  [225, 270, 315],
  [180, 0, 0],
  [135, 90, 45],
] as const;

/** The nearest of eight directions from one place to another. */
function facingOf(from: Position, to: Position): number {
  const x = to.x - from.x;
  const z = to.z - from.z;
  const alongX = Math.abs(x) > Math.abs(z) * HALF_EIGHTH ? Math.sign(x) : 0;
  const alongZ = Math.abs(z) > Math.abs(x) * HALF_EIGHTH ? Math.sign(z) : 0;
  return EIGHTHS[alongZ + 1]?.[alongX + 1] ?? 0;
}

const flatSquare = (a: Position, b: Position): number =>
  (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z);

/** A point of a template, in the room. */
const inRoom = ({ x, y, z }: Position, corner: Position): Position => ({
  x: corner.x + x,
  y: corner.y + y,
  z: corner.z + z,
});

/** Where a group can stand in a room: its posts in a drawn order, and then its middle. */
function standsOf({ marks }: Template, rng: Rng): Position[] {
  const at = (kind: TemplateMark['mark']): Position[] =>
    marks.filter(({ mark }) => mark === kind).map(({ position }) => position);
  return [...shuffled(rng, at('post')), ...at('middle')];
}

/** Those of one group on the stands of their room, each facing its fire, or else its door. */
function spawnsOf(
  group: DungeonGroup,
  { template }: Placed,
  corner: Position,
  door: Position,
  rng: Rng,
): Spawn[] {
  const stands = standsOf(template, rng);
  const fires = template.lights
    .filter(({ lit }) => lit)
    .map(({ position }) => inRoom(position, corner));
  return group.map(({ character, personality }, i) => {
    const stand = stands[i];
    if (!stand) {
      throw new Error(
        `${template.id} has ${String(stands.length)} stands, and a group of ${String(group.length)} is put there`,
      );
    }
    const position = inRoom(stand, corner);
    const [fire] = [...fires].sort((a, b) => flatSquare(position, a) - flatSquare(position, b));
    return {
      character,
      control: 'brain',
      personality,
      position,
      facing: facingOf(position, fire ?? door),
    };
  });
}

/** The layout that is filled, as `emit` has it. */
export interface Layout {
  readonly board: Board;
  readonly cornerOf: (spot: Spot) => Position;
  /** The joins of the plan, in its order. */
  readonly joins: readonly Join[];
}

export interface Filling {
  readonly spawns: Spawn[];
  readonly fights: PlanFight[];
  /** What each treasure of a side room is worth, by the place of the room in the plan. */
  readonly worths: ReadonlyMap<number, number>;
}

/**
 * The halls get the groups of the table in their order from the entrance, the last one again where
 * there are more halls, and the room before the exit its own. Each side room draws a row. Rooms go
 * in the order of the plan, and a room's group is drawn before its posts.
 */
export function fill(
  { board, cornerOf, joins }: Layout,
  { fights: table }: DungeonKind,
  seed: number,
  attempt: number,
): Filling {
  const rng = createRng(streamSeed(streamSeed(seed, attempt), FILL));
  const beforeExit = board.beforeExit();
  let halls = 0;
  const worths = new Map<number, number>();
  const groupOf = ({ part }: Placed, placed: number): DungeonGroup | undefined => {
    if (part === 'main') {
      if (placed === beforeExit) return table.beforeExit;
      return table.halls[Math.min(halls++, table.halls.length - 1)];
    }
    if (part !== 'side' || table.side.length === 0) return undefined;
    const row = table.side[between(rng, { least: 0, most: table.side.length - 1 })];
    if (row) worths.set(placed, row.worth);
    return row?.group;
  };

  const spawns: Spawn[] = [];
  const fights: PlanFight[] = [];
  board.placed.forEach((room, placed) => {
    const group = groupOf(room, placed);
    if (!group || group.length === 0) return;
    const join = joins.find(({ ends }) => ends.some((end) => end.placed === placed));
    if (!join) throw new Error(`${room.template.id} is joined to nothing`);
    const first = spawns.length;
    spawns.push(...spawnsOf(group, room, cornerOf(room.spot), join.at, rng));
    fights.push({ placed, spawns: group.map((_, i) => first + i) });
  });
  return { spawns, fights, worths };
}
