/**
 * Whether a layout has what its kind of dungeon asks, can all be got to, and leads to its exit
 * through the room before it alone.
 */
import type { CountRange, DungeonKind } from '@mastema/contracts';

import type { Board } from './board';
import type { Part } from './plan';

const within = ({ least, most }: CountRange, count: number): boolean =>
  count >= least && count <= most;

export function holds(board: Board, kind: DungeonKind): boolean {
  const count = (...parts: Part[]): number =>
    board.placed.filter(({ part }) => parts.includes(part)).length;
  return (
    within(kind.mainRooms, count('entrance', 'main', 'exit')) &&
    within(kind.sideRooms, count('side')) &&
    within(kind.stairs, count('stair')) &&
    // Each way beyond those that join everything once is a loop.
    within(kind.loops, board.joins.length - board.placed.length + 1) &&
    // A loop between two loop passages would lie wholly on the loops that they are of.
    !board.loops.some(({ ends: [a, b] }) => board.bothLoops(a, b)) &&
    // A flood from the first template, the entrance, comes to all of them.
    board.reach(0).size === board.placed.length &&
    !board.reach(0, board.beforeExit()).has(board.exit())
  );
}
