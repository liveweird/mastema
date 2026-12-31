/**
 * What stands in a dungeon of the candidates that its templates state (ADR 0010): glows, shafts,
 * cobwebs, pyres and piles of things that burn. It is drawn after the layout, each of the five from
 * a stream of chance of its own, so it moves no layout, group or find.
 */
import type {
  CountRange,
  DungeonKind,
  RoomLight,
  RoomPiece,
  Template,
  TemplatePile,
  TemplatePyre,
} from '@mastema/contracts';

import type { Board, Placed } from './board';
import { between, shuffled, streamSeed } from './chance';
import type { Spot } from './lattice';
import { createRng, type Rng } from './rng';

/** Which of the streams of an attempt each of the five draws from. */
const GLOW = 0x474c4f57;
const SHAF = 0x53484146;
const COBW = 0x434f4257;
const PYRE = 0x50595245;
const BURN = 0x4255524e;

/** A candidate that stands, as its template states it, and where that template is. */
export interface Drawn<T> {
  readonly of: T;
  readonly spot: Spot;
}

export interface Dressing {
  /** The glows, then the shafts, each in the order of the plan. */
  readonly lights: Drawn<RoomLight>[];
  readonly pieces: Drawn<RoomPiece>[];
  /** The rooms whose fire is a pyre, by their places in the plan. */
  readonly pyres: ReadonlyMap<number, TemplatePyre>;
  /** The piles of things that burn, one to a room at the most, in the order of the plan. */
  readonly piles: Drawn<TemplatePile>[];
}

/** A template with a pyre for its fire: in the same places of its lists, so that no index moves. */
export function burning(template: Template, { instead, light, piece }: TemplatePyre): Template {
  return {
    ...template,
    lights: template.lights.with(instead.light, light),
    pieces: template.pieces.with(instead.piece, piece),
  };
}

/**
 * Whether no other template has a cell within `clear` metres of a candidate, seen from above, on the
 * storey of the candidate or the one below. A light without a shadow would shine through the wall or
 * the floor between them.
 */
function isClear(
  board: Board,
  placed: number,
  { spot }: Placed,
  { position }: RoomLight,
  { cell, storey, dressing: { clear } }: DungeonKind,
): boolean {
  const x = spot.x * cell + position.x;
  const z = spot.z * cell + position.z;
  const level = spot.storey + Math.floor(position.y / storey);
  /** The cells along an axis that reach to within `clear` of a coordinate, and how far each is. */
  const around = (at: number): { index: number; apart: number }[] => {
    const first = Math.floor((at - clear) / cell);
    const count = Math.floor((at + clear) / cell) - first + 1;
    return Array.from({ length: count }, (_, i) => {
      const index = first + i;
      return { index, apart: Math.max(0, index * cell - at, at - (index + 1) * cell) };
    });
  };
  return around(x).every((alongX) =>
    around(z).every(
      (alongZ) =>
        alongX.apart * alongX.apart + alongZ.apart * alongZ.apart > clear * clear ||
        [level, level - 1].every((at) => {
          const holder = board.holder(alongX.index, alongZ.index, at);
          return holder === undefined || holder === placed;
        }),
    ),
  );
}

/**
 * Whether no other template takes the cell of a candidate, on any storey: daylight falls through
 * open stone, and reaches nobody under a floor.
 */
function isAlone(
  board: Board,
  placed: number,
  { spot }: Placed,
  { position }: RoomLight,
  { cell }: DungeonKind,
): boolean {
  const x = spot.x + Math.floor(position.x / cell);
  const z = spot.z + Math.floor(position.z / cell);
  return board.placed.every(
    ({ template: { cells }, spot: at }, other) =>
      other === placed || x < at.x || x >= at.x + cells.x || z < at.z || z >= at.z + cells.z,
  );
}

/** Where a candidate of each list may stand. */
const MAY_STAND = { glows: isClear, shafts: isAlone };

/**
 * The rooms with a candidate that may stand, in the order of the plan, are shuffled, and so many of
 * the first ones as are drawn get one. Each of those then takes one number, which picks among its
 * candidates.
 */
function drawRooms<T>(
  { placed }: Board,
  candidatesOf: (room: Placed, placed: number) => readonly T[],
  count: CountRange,
  rng: Rng,
): (Drawn<T> & { readonly placed: number })[] {
  const rooms = placed.flatMap((room, at) => {
    const candidates = candidatesOf(room, at);
    return candidates.length > 0 ? [{ placed: at, spot: room.spot, candidates }] : [];
  });
  const chosen = new Set(shuffled(rng, rooms).slice(0, between(rng, count)));
  return rooms
    .filter((room) => chosen.has(room))
    .map(({ placed, spot, candidates }) => ({
      of: candidates[Math.floor(rng.next() * candidates.length)] as T,
      spot,
      placed,
    }));
}

function drawLights(
  board: Board,
  list: 'glows' | 'shafts',
  count: CountRange,
  kind: DungeonKind,
  rng: Rng,
): Drawn<RoomLight>[] {
  return drawRooms(
    board,
    (room, placed) =>
      room.template.dressing[list].filter((light) =>
        MAY_STAND[list](board, placed, room, light, kind),
      ),
    count,
    rng,
  );
}

/** Each candidate takes one number, and hangs with the chance that is the share. */
function drawCobwebs(
  placed: readonly { template: Template; spot: Spot }[],
  share: number,
  rng: Rng,
): Drawn<RoomPiece>[] {
  return placed.flatMap(({ template, spot }) =>
    template.dressing.cobwebs.filter(() => rng.next() < share).map((of) => ({ of, spot })),
  );
}

export function dress(board: Board, kind: DungeonKind, seed: number, attempt: number): Dressing {
  const { glows, shafts, cobwebs, pyres, burnables } = kind.dressing;
  const stream = (of: number): Rng => createRng(streamSeed(streamSeed(seed, attempt), of));
  return {
    lights: [
      ...drawLights(board, 'glows', glows, kind, stream(GLOW)),
      ...drawLights(board, 'shafts', shafts, kind, stream(SHAF)),
    ],
    pieces: drawCobwebs(board.placed, cobwebs, stream(COBW)),
    pyres: new Map(
      drawRooms(board, ({ template }) => template.dressing.pyres, pyres, stream(PYRE)).map(
        ({ placed, of }) => [placed, of],
      ),
    ),
    piles: drawRooms(board, ({ template }) => template.dressing.burnables, burnables, stream(BURN)),
  };
}
