// The two rules that keep a dungeon worth playing: no loop leads round the room before the exit,
// and nothing lies higher where the camera would have it hide what lies lower (ADR 0010).
import type { DungeonKind, Template } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { Board } from '../src/board';
import { holds } from '../src/check';
import { libraryOf } from '../src/library';
import { addLoop } from '../src/loops';
import { createRng } from '../src/rng';
import { CROSSING, KIND, STAIR_X, template, TEMPLATES } from './fixtures';

type Side = Template['sockets'][number]['side'];

/** A template with sockets on these sides alone, each at cell 0. */
const only = (...sides: readonly Side[]): Template =>
  template({ id: 'only', kind: 'room', cells: [1, 1], doors: sides.map((side) => [side, 0]) });

/** The place of the socket on a side of a template, at a cell of that side. */
const on = ({ sockets }: Template, side: Side, cell = 0): number =>
  sockets.findIndex((socket) => socket.side === side && socket.cell === cell);

/** Joins two placed templates of a board that stand side by side along x. */
function joinEast(board: Board, west: number, east: number): void {
  board.join(
    { placed: west, socket: on(board.get(west).template, '+x') },
    { placed: east, socket: on(board.get(east).template, '-x') },
  );
}

/** Crossings in a row along x, each joined to the next, as the parts of a main path. */
function row(parts: readonly ('entrance' | 'main' | 'exit')[]): Board {
  const board = new Board(KIND);
  const east = CROSSING.sockets.findIndex(({ side }) => side === '+x');
  const west = CROSSING.sockets.findIndex(({ side }) => side === '-x');
  parts.forEach((part, x) => {
    const placed = board.add(CROSSING, { x, z: 0, storey: 0 }, part);
    if (x > 0) board.join({ placed: x - 1, socket: east }, { placed, socket: west });
  });
  return board;
}

describe('the room before the exit', () => {
  const kind: DungeonKind = {
    ...KIND,
    mainRooms: { least: 3, most: 4 },
    sideRooms: { least: 0, most: 0 },
    stairs: { least: 0, most: 0 },
    loops: { least: 0, most: 2 },
  };

  it('is asked for by the check: a way round it does not hold', () => {
    const skips = row(['entrance', 'main', 'exit']);
    expect(holds(skips, kind)).toBe(true);

    // From the entrance to the exit, past the room between them.
    skips.join({ placed: 0, socket: 2 }, { placed: 2, socket: 2 });
    expect(holds(skips, kind)).toBe(false);
  });

  it('may be the only one that a loop cannot pass by', () => {
    const board = row(['entrance', 'main', 'main', 'exit']);
    board.join({ placed: 0, socket: 2 }, { placed: 2, socket: 2 });

    expect(holds(board, kind)).toBe(true);
  });

  it('is not led round by a loop: there is none where only such a way is to be had', () => {
    const board = row(['entrance', 'main', 'exit']);

    expect(addLoop(board, createRng(1), libraryOf(TEMPLATES), 6)).toBe(false);
    expect(board.placed).toHaveLength(3);
  });

  it('leaves the loops that pass other rooms by', () => {
    for (let seed = 0; seed < 20; seed++) {
      const board = row(['entrance', 'main', 'main', 'exit']);

      expect(addLoop(board, createRng(seed), libraryOf(TEMPLATES), 6)).toBe(true);
      expect(board.reach(0, 2).has(3)).toBe(false);
    }
  });
});

describe('the cells of the board', () => {
  const block = template({ id: 'block', kind: 'room', cells: [1, 1], doors: [['-x', 0]] });
  const spot = (x: number, storey: number) => ({ x, z: 0, storey });
  /** A board with one template put down. */
  function under(put: Template, storey: number, x = 0): Board {
    const board = new Board(KIND);
    board.add(put, spot(x, storey), 'main');
    return board;
  }

  it('gives a cell of a storey to one template', () => {
    expect(under(block, 0).fits(block, spot(0, 0))).toBe(false);
  });

  it.each([1, -1, 2, -3])('gives the same cell to another %i storeys over it', (storeys) => {
    expect(under(block, 0).fits(block, spot(0, storeys))).toBe(true);
  });

  it('gives a template of two storeys its cells on both, and on no third', () => {
    const board = under(STAIR_X, 0);

    for (let x = 0; x < STAIR_X.cells.x; x++) {
      const fits = [-1, 0, 1, 2].map((storey) => board.fits(block, spot(x, storey)));

      expect(fits, `cell ${String(x)}`).toEqual([true, false, false, true]);
    }
  });

  it('takes both storeys of a template of two, from where it stands', () => {
    const board = under(block, 1, 1);

    expect([-1, 0, 1, 2].map((storey) => board.fits(STAIR_X, spot(0, storey)))).toEqual([
      true,
      false,
      false,
      true,
    ]);
  });

  it('gives back every storey of what is taken up again', () => {
    const board = new Board(KIND);
    const mark = board.mark();
    board.add(STAIR_X, spot(0, 0), 'stair');
    board.restore(mark);

    expect(board.fits(block, spot(0, 0))).toBe(true);
    expect(board.fits(block, spot(0, 1))).toBe(true);
  });
});

describe('the check', () => {
  const kind: DungeonKind = {
    ...KIND,
    mainRooms: { least: 3, most: 3 },
    sideRooms: { least: 0, most: 0 },
    stairs: { least: 0, most: 0 },
    loops: { least: 0, most: 0 },
  };

  it.each([
    ['main rooms', { mainRooms: { least: 4, most: 4 } }],
    ['side rooms', { sideRooms: { least: 1, most: 1 } }],
    ['stairs', { stairs: { least: 1, most: 1 } }],
    ['loops', { loops: { least: 1, most: 1 } }],
  ])('counts the %s', (_what, asked) => {
    const board = row(['entrance', 'main', 'exit']);

    expect(holds(board, kind)).toBe(true);
    expect(holds(board, { ...kind, ...asked })).toBe(false);
  });

  it('floods the joins: what none of them leads to does not hold', () => {
    const board = row(['entrance', 'main', 'exit']);
    board.add(CROSSING, { x: 0, z: 1, storey: 0 }, 'passage');
    // A second doorway, so that there are as many joins as if all of it were joined.
    board.join({ placed: 0, socket: 2 }, { placed: 1, socket: 2 });

    expect(holds(board, kind)).toBe(false);
  });

  it('asks that no loop lie wholly on another', () => {
    const board = row(['entrance', 'main', 'exit']);
    const below = [0, 1].map((x) => board.add(CROSSING, { x, z: 1, storey: 0 }, 'loop'));
    const [a, b] = below as [number, number];
    joinEast(board, a, b);
    board.join({ placed: 0, socket: 3 }, { placed: a, socket: 2 });
    board.join({ placed: 1, socket: 3 }, { placed: b, socket: 2 });
    // Only the ends of a loop are asked here, not the joins of its way.
    const noted = (ends: [number, number]) => ({ ends, first: 0, after: 0 });
    board.loops.push(noted([0, 1]));
    const two = { ...kind, loops: { least: 0, most: 2 } };
    expect(holds(board, two)).toBe(true);

    board.join({ placed: a, socket: 3 }, { placed: b, socket: 3 });
    board.loops.push(noted([a, b]));
    expect(holds(board, two)).toBe(false);
  });
});

describe('a loop', () => {
  /** A chain of three loop passages between two rooms, whose free doorways are all there are. */
  function chain(last: Template): Board {
    const board = new Board(KIND);
    const parts = [only('+x'), CROSSING, CROSSING, CROSSING, last];
    parts.forEach((part, x) => {
      const placed = board.add(part, { x, z: 0, storey: 0 }, x % 4 === 0 ? 'side' : 'loop');
      if (x > 0) joinEast(board, placed - 1, placed);
    });
    return board;
  }

  it('does not join two loop passages: it would lie wholly on the loop that they are of', () => {
    expect(addLoop(chain(only('-x')), createRng(1), libraryOf(TEMPLATES), 6)).toBe(false);
  });

  it('may join a loop passage to a room', () => {
    for (let seed = 0; seed < 20; seed++) {
      const board = chain(only('-x', '+z'));

      expect(addLoop(board, createRng(seed), libraryOf(TEMPLATES), 6)).toBe(true);
      // The check goes by what is noted here.
      expect(board.loops).toHaveLength(1);
      expect(board.loops[0]?.ends).toContain(4);
    }
  });

  // Each cell of the one way there is fits, and all of them together are a cell too wide.
  it('takes back what it put down of a way that does not fit after all', () => {
    const above = template({
      id: 'above',
      kind: 'room',
      cells: [2, 1],
      doors: [
        ['+z', 0],
        ['+z', 1],
      ],
    });
    /** Two rooms side by side below a third, each with one free doorway, outwards. */
    function under(kind: DungeonKind): Board {
      const board = new Board(kind);
      board.add(above, { x: 0, z: -1, storey: 0 }, 'entrance');
      [only('-x', '-z'), only('+x', '-z')].forEach((room, x) => {
        const placed = board.add(room, { x, z: 0, storey: 0 }, 'side');
        board.join({ placed: 0, socket: on(above, '+z', x) }, { placed, socket: on(room, '-z') });
      });
      return board;
    }
    const wide = under(KIND);
    expect(addLoop(wide, createRng(1), libraryOf(TEMPLATES), 6)).toBe(true);

    // Cells of 40 m: a layout may span 3 of them, and the way round needs 4.
    const narrow = under({ ...KIND, cell: 40 });
    expect(addLoop(narrow, createRng(1), libraryOf(TEMPLATES), 6)).toBe(false);
    expect([narrow.placed.length, narrow.joins.length]).toEqual([3, 2]);
  });
});
