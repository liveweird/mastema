/**
 * A dungeon from a seed, a kind of dungeon and room templates (decisions 36 to 40 of
 * docs/milestones/m4.md, ADR 0010): the same three give the same dungeon on every engine.
 */
import type { DungeonKind, Template } from '@mastema/contracts';

import { Board } from './board';
import { between, streamSeed } from './chance';
import { holds } from './check';
import { emit } from './emit';
import { layRow } from './fallback';
import { addSideRooms, growMainPath } from './grow';
import { type Library, libraryOf } from './library';
import { addLoop } from './loops';
import type { Dungeon } from './plan';
import { createRng, type Rng } from './rng';

/** Raised whenever the same input gives another dungeon. */
export const GENERATOR_VERSION = 16;

/** One attempt: the main path, then the side rooms, then the loops. */
function layOut(board: Board, rng: Rng, kind: DungeonKind, library: Library): boolean {
  const rooms = between(rng, kind.mainRooms);
  const sides = between(rng, kind.sideRooms);
  const stairs = between(rng, kind.stairs);
  const loops = between(rng, kind.loops);
  if (!growMainPath(board, rng, library, rooms, stairs)) return false;
  addSideRooms(board, rng, library, sides);
  for (let loop = 0; loop < loops; loop++) {
    if (!addLoop(board, rng, library, kind.loopCells)) break;
  }
  return holds(board, kind);
}

/** `seed` is a whole number; only its low 32 bits count. */
export function generate(seed: number, kind: DungeonKind, templates: readonly Template[]): Dungeon {
  const library = libraryOf(templates);
  const whole = seed >>> 0;
  for (let attempt = 0; attempt < kind.attempts; attempt++) {
    const board = new Board(kind);
    if (layOut(board, createRng(streamSeed(whole, attempt)), kind, library)) {
      return emit(board, kind, GENERATOR_VERSION, whole, attempt, false);
    }
  }
  const row = new Board(kind);
  const rooms = kind.mainRooms.least;
  if (!layRow(row, library, rooms)) {
    throw new Error(
      `the row of ${String(rooms)} rooms that ${kind.id} falls back on cannot be laid out: ` +
        'the templates do not join towards +x, or the row is longer than the 100 m a dungeon may span',
    );
  }
  return emit(row, kind, GENERATOR_VERSION, whole, kind.attempts, true);
}
