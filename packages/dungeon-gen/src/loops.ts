/**
 * Loops: a passage through free cells between two free sockets of one storey, found breadth-first.
 */
import type { Template } from '@mastema/contracts';

import type { Board, FreeDoor } from './board';
import { shuffled } from './chance';
import { across, keyOfDoor, type Side, SIDES } from './lattice';
import type { Library } from './library';
import type { Rng } from './rng';

/** A cell of a way that is being looked for. */
interface Cell {
  readonly x: number;
  readonly z: number;
  /** The side of this cell by which the way comes in. */
  readonly from: Side;
  readonly before: Cell | null;
  /** How many cells the way is long, this one counted. */
  readonly length: number;
}

interface Found {
  readonly last: Cell;
  /** The side of the last cell by which the way leaves it. */
  readonly out: Side;
  readonly goal: FreeDoor;
}

/** The place of a passage's socket on a side, or -1. */
const socketOn = (passage: Template, side: Side): number =>
  passage.sockets.findIndex((socket) => socket.side === side && socket.storey === 0);

const passagesFor = (library: Library, from: Side, out: Side): Template[] =>
  library.loopPassages.filter(
    (passage) => socketOn(passage, from) >= 0 && socketOn(passage, out) >= 0,
  );

/** Whether a way between two placed templates would lead round the room before the exit. */
function roundOf(board: Board): (a: number, b: number) => boolean {
  const guard = board.beforeExit();
  const before = board.reach(0, guard);
  const beyond = board.reach(board.exit(), guard);
  return (a, b) => (before.has(a) && beyond.has(b)) || (beyond.has(a) && before.has(b));
}

/**
 * The shortest way from a free doorway to that of another template that it does not meet yet, that
 * does not lie wholly on a loop, and that does not lead round the room before the exit.
 */
function search(
  board: Board,
  rng: Rng,
  library: Library,
  start: FreeDoor,
  goals: ReadonlyMap<string, FreeDoor>,
  longest: number,
  goesRound: (a: number, b: number) => boolean,
): Found | null {
  const sides = shuffled(rng, SIDES);
  const { storey } = start.door;
  const open: Cell[] = [];
  const seen = new Set<string>();
  const enter = (x: number, z: number, from: Side, before: Cell | null): void => {
    const length = (before?.length ?? 0) + 1;
    const key = [x, z, from].join();
    const free = library.loopPassages.some((passage) => board.fits(passage, { x, z, storey }));
    if (length > longest || seen.has(key) || !free) return;
    seen.add(key);
    open.push({ x, z, from, before, length });
  };
  const first = across(start.door);
  enter(first.x, first.z, first.side, null);

  // The list grows while it is read, so that cells are taken in the order of their length.
  for (const cell of open) {
    for (const out of sides) {
      if (out === cell.from || passagesFor(library, cell.from, out).length === 0) continue;
      const next = across({ x: cell.x, z: cell.z, storey, side: out });
      const goal = goals.get(keyOfDoor(next));
      const from = start.end.placed;
      const to = goal?.end.placed;
      if (goal && to !== undefined && to !== from && !board.meet(from, to)) {
        if (!board.bothLoops(from, to) && !goesRound(from, to)) return { last: cell, out, goal };
      }
      enter(next.x, next.z, next.side, cell);
    }
  }
  return null;
}

/** Puts the passages of a way down. False where they do not all fit, which leaves the board. */
function lay(
  board: Board,
  rng: Rng,
  library: Library,
  start: FreeDoor,
  { last, out, goal }: Found,
): boolean {
  const way: { cell: Cell; out: Side }[] = [];
  let leaves = out;
  for (let cell: Cell | null = last; cell; cell = cell.before) {
    way.unshift({ cell, out: leaves });
    leaves = across({ x: cell.x, z: cell.z, storey: 0, side: cell.from }).side;
  }
  const mark = board.mark();
  let open = start.end;
  for (const { cell, out } of way) {
    const [passage] = shuffled(rng, passagesFor(library, cell.from, out));
    const spot = { x: cell.x, z: cell.z, storey: start.door.storey };
    // A way that crosses itself, or one that leaves the span by all its cells together.
    if (!passage || !board.fits(passage, spot)) {
      board.restore(mark);
      return false;
    }
    const placed = board.add(passage, spot, 'loop');
    board.join(open, { placed, socket: socketOn(passage, cell.from) });
    open = { placed, socket: socketOn(passage, out) };
  }
  board.join(open, goal.end);
  board.loops.push({
    ends: [start.end.placed, goal.end.placed],
    first: mark.joins,
    after: board.joins.length,
  });
  return true;
}

/** Adds one loop of up to `longest` cells, if there is room for one. */
export function addLoop(board: Board, rng: Rng, library: Library, longest: number): boolean {
  const free = board.freeDoors();
  const goals = new Map(free.map((each) => [keyOfDoor(each.door), each]));
  const goesRound = roundOf(board);
  return shuffled(rng, free).some((start) => {
    const found = search(board, rng, library, start, goals, longest, goesRound);
    return found !== null && lay(board, rng, library, start, found);
  });
}
