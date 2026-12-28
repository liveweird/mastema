/**
 * What there is in a dungeon to be picked up (ADR 0010). Some of it lies there: its kind states rows
 * of items, and how many side rooms get one of each row, on a mark `find`. And some of its guards
 * hold an item, which lies by them once they have fallen. It is drawn after the layout, from streams
 * of chance of its own, so it moves no layout and no group.
 */
import type { DungeonKind, RoomFind, Spawn } from '@mastema/contracts';

import type { Board } from './board';
import { between, shuffled, streamSeed } from './chance';
import type { PlanMark } from './plan';
import { createRng } from './rng';

/** Which of the streams of an attempt the first row draws from; each row after it takes the next. */
const FINDS = 0x46494e44;
/** The stream of the drops, below that of the first row, so that no row can come to it. */
const DROPS = 0x44524f50;

/**
 * Row by row: the side rooms that still have a mark, in the order of the plan, are shuffled, and so
 * many of the first ones as are drawn get one, each on its next mark. The items of the row are
 * shuffled and dealt in turn over those rooms. The finds are given row by row, each in the order of
 * the plan.
 */
export function layFinds(
  board: Board,
  marks: readonly PlanMark[],
  { finds }: DungeonKind,
  seed: number,
  attempt: number,
): RoomFind[] {
  let free = marks.filter(
    ({ mark, placed }) => mark === 'find' && board.get(placed).part === 'side',
  );
  return finds.flatMap(({ items, count }, row) => {
    const rng = createRng(streamSeed(streamSeed(seed, attempt), FINDS + row));
    const rooms = [...new Set(free.map(({ placed }) => placed))];
    const chosen = new Set(shuffled(rng, rooms).slice(0, between(rng, count)));
    const dealt = shuffled(rng, items);
    // The marks of a room follow one another: the first of each is its next.
    const taken = free.filter(
      ({ placed }, i) => chosen.has(placed) && free[i - 1]?.placed !== placed,
    );
    free = free.filter((mark) => !taken.includes(mark));
    return taken.map(({ position }, i) => ({
      item: dealt[i % dealt.length] as string,
      position,
      heldBy: null,
    }));
  });
}

/**
 * What the guards hold, in the order of the spawns. Each takes two numbers, whether he holds one and
 * which, whether his character has a row or not: so a change of one row moves no other guard's drop.
 */
export function layDrops(
  spawns: readonly Spawn[],
  { drops }: DungeonKind,
  seed: number,
  attempt: number,
): RoomFind[] {
  const rng = createRng(streamSeed(streamSeed(seed, attempt), DROPS));
  return spawns.flatMap(({ character, position }, heldBy) => {
    const whether = rng.next();
    const which = rng.next();
    const row = drops.find((each) => each.character === character);
    if (!row || whether >= row.chance) return [];
    const item = row.items[Math.floor(which * row.items.length)] as string;
    return [{ item, position: { ...position }, heldBy }];
  });
}
