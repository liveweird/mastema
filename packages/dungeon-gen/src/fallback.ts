/**
 * The plain dungeon for a seed that no attempt laid out: the entrance, some halls and the exit in a
 * row along x, each joined straight to the next. It has no side room, no stair and no loop.
 */
import type { Template } from '@mastema/contracts';

import type { Board } from './board';
import { socketsByPlace, spotAt } from './lattice';
import type { Library } from './library';

const opens = (template: Template): boolean => template.sockets.some(({ side }) => side === '+x');

/** Puts one of these templates on a free doorway towards +x of `last`, and gives its place. */
function append(
  board: Board,
  last: number,
  templates: readonly Template[],
  part: 'main' | 'exit',
): number | null {
  for (const { end, door } of board.freeDoors([last])) {
    if (door.side !== '+x') continue;
    for (const template of templates) {
      for (const socket of socketsByPlace(template)) {
        const spot = spotAt(template, socket, door);
        if (!spot || !board.fits(template, spot)) continue;
        const placed = board.add(template, spot, part);
        board.join(end, { placed, socket });
        return placed;
      }
    }
  }
  return null;
}

/** False where the templates cannot even stand in a row. */
export function layRow(board: Board, library: Library, rooms: number): boolean {
  const entrance = library.entrances.find(opens);
  if (!entrance) return false;
  let last = board.add(entrance, { x: 0, z: 0, storey: 0 }, 'entrance');
  const halls = library.halls.filter(opens);
  for (let room = 1; room < rooms; room++) {
    const ends = room === rooms - 1;
    const next = append(board, last, ends ? library.exits : halls, ends ? 'exit' : 'main');
    if (next === null) return false;
    last = next;
  }
  return true;
}
