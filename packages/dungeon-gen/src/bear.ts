/**
 * Who of those in a dungeon begins with a lit torch in his hand (step 11 of
 * docs/milestones/m8.md). It is drawn after the filling, from a stream of chance of its own, so it
 * moves no layout, group, find or dressing.
 */
import type { DungeonKind, Room, RoomLight, Spawn } from '@mastema/contracts';

import type { Board } from './board';
import { between, shuffled, streamSeed } from './chance';
import type { PlanFight, Position } from './plan';
import { createRng } from './rng';

/** Which of the streams of an attempt the bearers are drawn from. */
const BEAR = 0x42454152;

/** How high over its bearer's feet a torch is stated. Once the run goes on, his hand places it. */
const HELD = 1.5;

/** A lit torch in the hand of the spawn at this place of the list, as a light of a room. */
export function torchInHand({ x, y, z }: Position, carriedBy: number): Room['lights'][number] {
  return {
    source: 'torch',
    position: { x, y: y + HELD, z },
    lit: true,
    mount: 'hand',
    towards: null,
    carriedBy,
  };
}

/** Those who stand in a dungeon, and where. */
export interface Filled {
  readonly board: Board;
  readonly spawns: readonly Spawn[];
  readonly fights: readonly PlanFight[];
}

/**
 * The torches of the bearers, in the order of the spawns. Those who may bear one are the spawns of
 * the named characters but for those of the first hall, so that a run's first fight is fought without
 * one. They are shuffled, and as many of the first as are drawn bear one.
 */
export function bearTorches(
  { board, spawns, fights }: Filled,
  { bearers: { characters, count } }: DungeonKind,
  seed: number,
  attempt: number,
): RoomLight[] {
  const beforeExit = board.beforeExit();
  const firstHall = board.placed.findIndex(
    ({ part }, placed) => part === 'main' && placed !== beforeExit,
  );
  const may = fights
    .filter(({ placed }) => placed !== firstHall)
    .flatMap((fight) => fight.spawns)
    .filter((at) => characters.includes(spawns[at]?.character ?? ''));
  const rng = createRng(streamSeed(streamSeed(seed, attempt), BEAR));
  const chosen = new Set(shuffled(rng, may).slice(0, between(rng, count)));
  return spawns.flatMap(({ position }, at) => (chosen.has(at) ? [torchInHand(position, at)] : []));
}
