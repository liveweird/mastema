// One who sneaks works a door slowly and is hardly heard (slice 6 of docs/milestones/m5.md).
import type { RoomDoorway } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  awareness,
  type Box,
  type Command,
  createSim,
  doorOf,
  type Pace,
  type Sim,
  step,
} from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import { block, slab } from '../walks';
import { GOBLIN, ofKind, placed, type Placed, play, RULES, run } from './fixtures';

/** The ticks of a work at a door, by `RULES`: the loud way and the quiet one. */
const LOUD = 30;
const QUIET = 72;

/** A hall 12 by 8 m, cut in two along x = 0 by a wall with a gap from z = -1 to 1. */
const WALLS: Box[] = [
  slab(-6.3, 6.3, -4.3, 4.3, 0),
  block(-6.3, -6, -4.3, 4.3),
  block(6, 6.3, -4.3, 4.3),
  block(-6.3, 6.3, -4.3, -4),
  block(-6.3, 6.3, 4, 4.3),
  block(-0.15, 0.15, -4.05, -0.95),
  block(-0.15, 0.15, 0.95, 4.05),
];

const doorway = (door: RoomDoorway['door']): RoomDoorway => ({
  centre: { x: 0, y: 1.5, z: 0 },
  size: { x: 0.3, y: 3, z: 2 },
  between: [0, 1],
  door,
});

/** A Warrior a metre before the doorway, facing it. */
const HERE: Placed = { x: -1 };

function scene(others: readonly Placed[] = [], door: RoomDoorway['door'] = 'shut'): Sim {
  return createSim({
    seed: 1,
    world: new FakeWorld(WALLS),
    boxes: WALLS,
    lights: [],
    rules: RULES,
    characters: [HERE, ...others].map(placed),
    doorways: [doorway(door)],
  });
}

const interact: Command = { kind: 'interact', character: 0 };
/** Holds a pace and stays where it is. */
const pace = (held: Pace): Command => ({ kind: 'move', character: 0, x: 0, z: 0, pace: held });

/** How loud the worker is on each tick from the press until the door has changed. */
function noises(sim: Sim, commands: Readonly<Record<number, readonly Command[]>>): number[] {
  const was = doorOf(sim, 0)?.shut;
  const heard: number[] = [];
  for (let tick = 1; doorOf(sim, 0)?.shut === was && tick <= 4 * QUIET; tick += 1) {
    step(sim, commands[tick] ?? []);
    heard.push(sim.characters[0]?.noise ?? -1);
  }
  return heard;
}

/** The noise of a whole work: so loud on each of its ticks, and nothing on that on which it is done. */
const work = (ticks: number, noise: number): number[] => [...Array<number>(ticks).fill(noise), 0];

describe('a door worked by one who sneaks', () => {
  it.each([
    ['opens', 'shut', 'opened'],
    ['shuts', 'open', 'shut'],
  ] as const)('%s it after the quiet seconds, and says how far it was heard', (_, door, kind) => {
    const sim = scene([], door);

    const events = run(sim, QUIET + 1, pace('sneak'), interact);

    expect(ofKind(events, kind)).toEqual([
      expect.objectContaining({ kind, character: 0, noise: 2, tick: QUIET + 1 }),
    ]);
  });

  it('is heard by the quiet noise for all of the longer time', () => {
    expect(noises(scene(), { 1: [pace('sneak'), interact] })).toEqual(work(QUIET, 2));
  });

  it.each(['walk', 'run'] as const)('is for one at a %s as loud and as short as ever', (held) => {
    const sim = scene();

    expect(noises(sim, { 1: [pace(held), interact] })).toEqual(work(LOUD, 6));
    expect(doorOf(sim, 0)?.since).toBe(LOUD + 1);
  });

  it('tells a loud one by its noise too', () => {
    const events = run(scene(), LOUD + 1, interact);

    expect(ofKind(events, 'opened')).toEqual([expect.objectContaining({ noise: 6 })]);
  });

  it.each(['walk', 'run'] as const)(
    'stays quiet and slow when he changes to a %s during the work',
    (held) => {
      expect(noises(scene(), { 1: [pace('sneak'), interact], 2: [pace(held)] })).toEqual(
        work(QUIET, 2),
      );
    },
  );

  it('stays loud and short when he starts to sneak during the work', () => {
    expect(noises(scene(), { 1: [interact], 2: [pace('sneak')] })).toEqual(work(LOUD, 6));
  });

  it('goes by the pace at which the work begins, not at which the press for it was made', () => {
    const sim = scene();
    // A press in the last ticks of a swing is kept until the hand is free.
    const events = play(sim, 150, {
      1: [{ kind: 'use', character: 0, skill: 'cleave' }],
      50: [interact],
      52: [pace('sneak')],
    });

    expect(ofKind(events, 'opened')).toEqual([expect.objectContaining({ noise: 2 })]);
  });
});

/** Whether a goblin with its back to him, `off` metres aside, hears anything of the work. */
function hears(off: number, held: Pace): boolean {
  const sim = scene([{ stats: GOBLIN, x: -1, z: off, facing: 90 }]);
  let heard = false;
  for (let tick = 1; tick <= QUIET; tick += 1) {
    step(sim, tick === 1 ? [pace(held), interact] : []);
    heard ||= awareness(sim, 1, 0).heard;
  }
  return heard;
}

describe('one who listens', () => {
  // Further off than it sees behind itself, and on either side of the reach of a quiet work.
  const near = 2 * GOBLIN.hearing - 0.1;
  const far = 2 * GOBLIN.hearing + 0.1;

  it.each([
    ['sneak', near, true],
    ['sneak', far, false],
    ['walk', near, true],
    ['walk', far, true],
  ] as const)('to a %s from %s m hears it: %s', (held, off, told) => {
    expect(hears(off, held)).toBe(told);
  });
});
