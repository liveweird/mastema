/**
 * What lies in a dungeon to be picked up (section 1.5 of docs/milestones/m7.md): its kind states how
 * many side rooms have one of its item, on their mark `find`. It is drawn after the layout, from a
 * stream of chance of its own, so it moves no layout and no group.
 */
import type { DungeonKind, RoomFind } from '@mastema/contracts';

import type { Board } from './board';
import { between, shuffled, streamSeed } from './chance';
import type { PlanMark } from './plan';
import { createRng } from './rng';

/** Which of the streams of an attempt the finds draw from. */
const FINDS = 0x46494e44;

/**
 * The side rooms with the mark, in the order of the plan, are shuffled, and so many of the first ones
 * as are drawn get the item, each on its first mark. They are given in the order of the plan.
 */
export function layFinds(
  board: Board,
  marks: readonly PlanMark[],
  { finds }: DungeonKind,
  seed: number,
  attempt: number,
): RoomFind[] {
  const rng = createRng(streamSeed(streamSeed(seed, attempt), FINDS));
  const marked = marks.filter(
    ({ mark, placed }) => mark === 'find' && board.get(placed).part === 'side',
  );
  const rooms = [...new Set(marked.map(({ placed }) => placed))];
  const chosen = new Set(shuffled(rng, rooms).slice(0, between(rng, finds.count)));
  return marked
    .filter(({ placed }, i) => chosen.has(placed) && marked[i - 1]?.placed !== placed)
    .map(({ position }) => ({ item: finds.item, position }));
}
