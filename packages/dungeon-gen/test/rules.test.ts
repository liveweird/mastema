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

describe('what lies higher', () => {
  const block = (cells: readonly [number, number] = [1, 1]): Template =>
    template({ id: 'block', kind: 'room', cells, doors: [['-x', 0]] });

  /** Whether a cell `up` storeys over another may stand `i` cells along x and `j` along z of it. */
  function fits(up: number, i: number, j: number): boolean {
    const low = new Board(KIND);
    low.add(block(), { x: 0, z: 0, storey: 0 }, 'main');
    const high = new Board(KIND);
    high.add(block(), { x: i, z: j, storey: up }, 'main');
    const higherSecond = low.fits(block(), { x: i, z: j, storey: up });
    // Which of the two was there first makes no difference.
    expect(high.fits(block(), { x: 0, z: 0, storey: 0 })).toBe(higherSecond);
    return higherSecond;
  }

  // With cells of 4 m, storeys of 3 m, walls of 1 m and 0.84 and 1.05 m hidden for each metre.
  it.each([
    [1, 1, 2],
    [2, 2, 2],
    [3, 3, 3],
  ])(
    'by %i storeys keeps more than %i cells along x or %i along z from the camera side',
    (up, x, z) => {
      for (let i = 0; i <= 5; i++) {
        for (let j = 0; j <= 5; j++) {
          if (i + j === 0) continue;
          expect(fits(up, i, j), `${String(i)}, ${String(j)}`).toBe(i > x || j > z);
        }
      }
    },
  );

  it('stands anywhere away from the camera', () => {
    for (const [i, j] of [
      [-1, 0],
      [0, -1],
      [-1, -1],
      [-1, 1],
      [1, -1],
    ] as const) {
      expect(fits(3, i, j), `${String(i)}, ${String(j)}`).toBe(true);
    }
  });

  it('hides nothing on its own storey', () => {
    expect(fits(0, 1, 1)).toBe(true);
  });

  it('reckons a stair by its high end, and what it may hide by its low end', () => {
    // Beside the low end of a stair, towards the camera: a room on the stair's lower storey.
    const board = new Board(KIND);
    board.add(block(), { x: 2, z: 0, storey: 0 }, 'main');

    expect(board.fits(STAIR_X, { x: 1, z: 1, storey: 0 })).toBe(false);
    // And a floor a storey up stays off the camera side of the stair's low storey.
    const stair = new Board(KIND);
    stair.add(STAIR_X, { x: 0, z: 0, storey: 0 }, 'stair');
    expect(stair.fits(block(), { x: 3, z: 0, storey: 1 })).toBe(false);
  });

  it('looks at every cell of a template, not at its corner alone', () => {
    const board = new Board(KIND);
    board.add(block([3, 3]), { x: 0, z: 0, storey: 0 }, 'main');

    expect(board.fits(block(), { x: 3, z: 2, storey: 1 })).toBe(false);
    expect(board.fits(block(), { x: 4, z: 2, storey: 1 })).toBe(true);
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
    board.loops.push([0, 1]);
    const two = { ...kind, loops: { least: 0, most: 2 } };
    expect(holds(board, two)).toBe(true);

    board.join({ placed: a, socket: 3 }, { placed: b, socket: 3 });
    board.loops.push([a, b]);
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
      expect(board.loops[0]).toContain(4);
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
