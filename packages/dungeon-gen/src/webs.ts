/**
 * The webs across ways (ADR 0010). A web hangs only on a doorway of a loop that has no door, so it
 * is never on the only way to anywhere: who does not want to cut it goes round. It is drawn after
 * the layout, from a stream of chance of its own, so it moves no layout, group, find or light.
 */
import type { DungeonKind, RoomDoorway } from '@mastema/contracts';

import type { Board } from './board';
import { streamSeed } from './chance';
import type { Part } from './plan';
import { createRng } from './rng';

/** Which of the streams of an attempt the webs draw from. */
const WEBS = 0x57454253;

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
