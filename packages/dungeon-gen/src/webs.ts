/**
 * The webs of a dungeon (ADR 0010), across ways and over things. A web across a way hangs only on a
 * doorway of a loop that has no door, so it is never on the only way to anywhere: who does not want
 * to cut it goes round. One over a thing hangs only in a side room. Each kind is drawn after the
 * layout, from a stream of chance of its own, so it moves no layout, group, find or light.
 */
import type { DungeonKind, RoomDoorway, RoomWeb } from '@mastema/contracts';

import type { Board } from './board';
import { streamSeed } from './chance';
import type { Part } from './plan';
import { createRng } from './rng';

/** Which of the streams of an attempt the webs draw from. */
const WEBS = 0x57454253;

/** And those over things. */
const OVER_THINGS = 0x5745424f;

/** A thing that can take a web: a treasure, or an unlit light, and in which template it stands. */
export interface Thing extends RoomWeb {
  readonly placed: number;
}

/** At whose doorways no web hangs: where the player starts, and on a stair. */
const BARE: readonly Part[] = ['entrance', 'stair'];

/**
 * The doorways with their webs, given and returned in the order of the joins. Each loop takes one
 * number, whether it has a doorway for a web or not, which picks among those that it has.
 */
export function hangWebs(
  board: Board,
  doorways: readonly RoomDoorway[],
  { webs }: DungeonKind,
  seed: number,
  attempt: number,
): RoomDoorway[] {
  const rng = createRng(streamSeed(streamSeed(seed, attempt), WEBS));
  const takes = (join: number): boolean => {
    const doorway = doorways[join];
    return (
      doorway?.door === 'none' &&
      doorway.between.every((placed) => !BARE.includes(board.get(placed).part))
    );
  };
  const hung = new Set(
    board.loops.map(({ first, after }) => {
      const open = Array.from({ length: after - first }, (_, i) => first + i).filter(takes);
      return open[Math.floor(rng.next() * open.length)];
    }),
  );
  return doorways.map((doorway, join) =>
    webs.perLoop > 0 && hung.has(join) ? { ...doorway, door: 'web' } : doorway,
  );
}

/**
 * The webs over the things of the side rooms. `things` are those of all templates, in plan order and
 * in each its treasures first. Each thing of a side room takes one number, and has a web where that
 * is below the share of the kind.
 */
export function hangOverThings(
  board: Board,
  things: readonly Thing[],
  { webs }: DungeonKind,
  seed: number,
  attempt: number,
): RoomWeb[] {
  const rng = createRng(streamSeed(streamSeed(seed, attempt), OVER_THINGS));
  return things
    .filter(({ placed }) => board.get(placed).part === 'side')
    .filter(() => rng.next() < webs.over)
    .map(({ over, thing }) => ({ over, thing }));
}
