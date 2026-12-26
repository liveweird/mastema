/** The main path, room by room from the entrance, and the side rooms off it. */
import type { Template } from '@mastema/contracts';

import type { Board, FreeDoor } from './board';
import { shuffled } from './chance';
import { type Door, doorOf, socketAt, socketsByPlace, type Spot, spotAt } from './lattice';
import type { Library } from './library';
import type { Rng } from './rng';

/** How many rooms one attempt puts down for its main path before it gives up. */
const TRIES = 200;

/** A template where it would stand, with the socket by which it would be entered. */
interface Fit {
  readonly template: Template;
  readonly spot: Spot;
  readonly socket: number;
}

/** Every way in which one of these templates can be joined to a free doorway. */
const fitsAt = (door: Door, templates: readonly Template[]): Fit[] =>
  templates.flatMap((template) =>
    socketsByPlace(template).flatMap((socket) => {
      const spot = spotAt(template, socket, door);
      return spot ? [{ template, spot, socket }] : [];
    }),
  );

/** The next room of the main path with what leads to it, from a free doorway of the last. */
interface Link {
  readonly from: FreeDoor;
  readonly between: Fit;
  /** The socket by which what lies between is left. */
  readonly out: number;
  readonly room: Fit;
}

/** `stair` says that the way between is left on another storey than it is entered on. */
function links(
  from: FreeDoor,
  between: readonly Template[],
  rooms: readonly Template[],
  stair: boolean,
): Link[] {
  return fitsAt(from.door, between).flatMap((fit) => {
    const { template, spot, socket } = fit;
    const entered = socketAt(template, socket).storey;
    return socketsByPlace(template)
      .filter((out) => out !== socket && (socketAt(template, out).storey !== entered) === stair)
      .flatMap((out) =>
        fitsAt(doorOf(template, spot, out), rooms).map((room) => ({
          from,
          between: fit,
          out,
          room,
        })),
      );
  });
}

/**
 * Lays the main path: the entrance, then each room joined by a passage or a stair to a free socket
 * of the last, going back a room when nothing fits. `stairs` of the ways between them are stairs.
 */
export function growMainPath(
  board: Board,
  rng: Rng,
  library: Library,
  rooms: number,
  stairs: number,
): boolean {
  const ways = Array.from({ length: rooms - 1 }, (_, way) => way);
  if (stairs > ways.length) return false;
  const stairWays = new Set(shuffled(rng, ways).slice(0, stairs));
  let tries = TRIES;

  const extend = (way: number, last: number): boolean => {
    if (way === rooms - 1) return true;
    const stair = stairWays.has(way);
    const ends = way === rooms - 2;
    const next = board
      .freeDoors([last])
      .flatMap((from) =>
        links(
          from,
          stair ? library.stairs : library.passages,
          ends ? library.exits : library.halls,
          stair,
        ),
      );
    for (const { from, between, out, room } of shuffled(rng, next)) {
      if (tries === 0) return false;
      const mark = board.mark();
      if (!board.fits(between.template, between.spot)) continue;
      const step = board.add(between.template, between.spot, stair ? 'stair' : 'passage');
      board.join(from.end, { placed: step, socket: between.socket });
      if (board.fits(room.template, room.spot)) {
        tries--;
        const reached = board.add(room.template, room.spot, ends ? 'exit' : 'main');
        board.join({ placed: step, socket: out }, { placed: reached, socket: room.socket });
        if (extend(way + 1, reached)) return true;
      }
      board.restore(mark);
    }
    return false;
  };

  const [entrance] = shuffled(rng, library.entrances);
  if (!entrance) return false;
  return extend(0, board.add(entrance, { x: 0, z: 0, storey: 0 }, 'entrance'));
}

/** Puts up to `count` side rooms on free sockets of what is not a side room itself. */
export function addSideRooms(board: Board, rng: Rng, library: Library, count: number): void {
  const onPath = board.placed.map((_, index) => index);
  for (let i = 0; i < count; i++) {
    const options = board
      .freeDoors(onPath)
      .flatMap((from) => fitsAt(from.door, library.sides).map((room) => ({ from, room })));
    const found = shuffled(rng, options).find(({ room }) => board.fits(room.template, room.spot));
    if (!found) return;
    const { from, room } = found;
    const placed = board.add(room.template, room.spot, 'side');
    board.join(from.end, { placed, socket: room.socket });
  }
}
