// What one knows of a door (slice 16b of docs/milestones/m4-doors.md): as it stood at the start,
// until it sees otherwise.
import type { RoomDoorway } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { type Box, createSim, doorOf, hashSim, type Sim, step } from '../../src';
import { ignite } from '../../src/burnables';
import { believeDoor, flipDoor } from '../../src/doors';
import { hasNoticed } from '../../src/senses';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { doorThing, SCORCHING } from '../combat/fire';
import { GOBLIN, placed, type Placed, RULES, WARRIOR } from '../combat/fixtures';
import { source } from '../fixtures';
import { block, slab } from '../walks';

/** A hall 24 by 12 m, cut in two along x = 0 by a wall with a gap from z = -1 to 1. */
const WALLS: Box[] = [
  slab(-12.3, 12.3, -6.3, 6.3, 0),
  block(-0.15, 0.15, -6, -1),
  block(-0.15, 0.15, 1, 6),
];

const doorway = (door: RoomDoorway['door'], x = 0, z = 0): RoomDoorway => ({
  centre: { x, y: 1.5, z },
  size: { x: 0.3, y: 3, z: 2 },
  between: [0, 1],
  door,
});

interface Options {
  readonly doorways?: readonly RoomDoorway[];
  readonly lit?: boolean;
  readonly boxes?: readonly Box[];
}

/** Nobody moves: every one of them is a player's, to whom no command is given. */
function scene(who: readonly Placed[], options: Options = {}): Sim {
  const { doorways = [doorway('shut')], lit = false, boxes = WALLS } = options;
  return createSim({
    seed: 1,
    world: new FakeWorld(boxes),
    lights: lit ? [{ source: source({ reach: 100 }), position: { x: -6, y: 2.5, z: 0 } }] : [],
    rules: RULES,
    characters: who.map((one) => placed({ stats: GOBLIN, ...one })),
    doorways,
  });
}

const known = (sim: Sim, id = 0): number[] => [...((sim as RunningSim).doors?.known[id] ?? [])];
const believed = (sim: Sim, id = 0): boolean[] =>
  ((sim as RunningSim).doors?.believed[id] ?? []).map((box) => box !== undefined);

/** Opens or shuts the door and lets everyone look. */
function flip(sim: Sim, door = 0): void {
  const running = sim as RunningSim;
  flipDoor(running.doors ?? expect.fail(), door, running.tick);
  step(sim);
}

describe('what one knows of a door', () => {
  it('everyone believes each door as it stood at the start', () => {
    const sim = scene([{ x: -9 }, { x: 9 }], {
      doorways: [doorway('shut'), doorway('open', 0, 4), doorway('none', 0, -4)],
    });
    for (let tick = 0; tick < 30; tick += 1) step(sim);

    for (const id of [0, 1]) {
      expect(known(sim, id)).toEqual([1, 0, 0]);
      expect(believed(sim, id)).toEqual([true, false, false]);
    }
  });

  it.each(['shut', 'open'] as const)(
    'a belief of a %s door changes only when its holder sees the door',
    (start) => {
      const was = start === 'shut' ? 1 : 0;
      const doorways = [doorway(start)];
      /** Who sees it change from the other state. */
      const sees = (who: Placed, options: Options = {}): boolean => {
        const sim = scene([who], { doorways, ...options });
        step(sim);
        flip(sim);
        const [now] = known(sim);
        expect(believed(sim)).toEqual([now === 1]);
        return now !== was;
      };

      // Near, whichever way it faces and with no light.
      expect(sees({ x: -1.8, facing: 180 })).toBe(true);
      expect(sees({ x: 1.8, facing: 0 })).toBe(true);
      // Further off: in its cone, and with light or within what it sees in the dark.
      expect(sees({ x: -5, facing: 0 })).toBe(true);
      expect(sees({ x: -5, facing: 180 })).toBe(false);
      expect(sees({ x: -9, facing: 0 })).toBe(false);
      expect(sees({ x: -9, facing: 0 }, { lit: true })).toBe(true);
      // And with a clear line to the handle.
      const pillar = [...WALLS, block(-3, -2.5, -0.5, 0.5)];
      expect(sees({ x: -5, facing: 0 }, { boxes: pillar })).toBe(false);
    },
  );

  it('to hear a door tells nothing of it', () => {
    // The worker is a Warrior at the door. The goblin stands with its back to it, 5 m off.
    const sim = scene(
      [
        { x: -5, facing: 180 },
        { stats: WARRIOR, x: -0.8 },
      ],
      { lit: true },
    );
    step(sim, [
      { kind: 'aim', character: 1, x: 0, z: 0 },
      { kind: 'interact', character: 1 },
    ]);
    let heard = false;
    for (let tick = 0; tick < 40; tick += 1) {
      step(sim);
      heard ||= hasNoticed(sim, 0, 1);
    }

    expect((sim as RunningSim).doors?.shut).toEqual([0]);
    expect(heard).toBe(true);
    expect(known(sim, 0)).toEqual([1]);
    expect(known(sim, 1)).toEqual([0]);
  });

  it('what one takes a door to be is part of the state', () => {
    const sim = scene([{ x: -9 }]);
    const running = sim as RunningSim;
    const doors = running.doors ?? expect.fail();
    flipDoor(doors, 0, running.tick);
    const before = hashSim(sim);
    believeDoor(doors, 0, 0);

    expect(known(sim)).toEqual([0]);
    expect(hashSim(sim)).not.toBe(before);
  });

  it('the dead learn nothing', () => {
    const sim = scene([{ x: -1.8 }]);
    const [dead] = (sim as RunningSim).characters;
    if (!dead) throw new Error('There is nobody');
    dead.dead = true;
    flip(sim);

    expect(known(sim)).toEqual([1]);
  });
});

describe('a door that has burnt through unseen', () => {
  it('is taken to be shut until its handle is seen', () => {
    const shut = doorway('shut');
    const sim = createSim({
      seed: 1,
      world: new FakeWorld(WALLS),
      lights: [{ source: source({ reach: 100 }), position: { x: -6, y: 2.5, z: 0 } }],
      rules: SCORCHING,
      // Both look away from it, and stand farther than they see without looking.
      characters: [{ x: -5, facing: 180 }, { x: -3 }].map((one) =>
        placed({ stats: GOBLIN, ...one }),
      ),
      burnables: [doorThing(shut)],
      doorways: [shut],
    });
    ignite(sim as RunningSim, 0, -1);
    for (let tick = 0; tick < 16 * 60; tick += 1) step(sim);

    expect(doorOf(sim, 0)?.shut).toBe(false);
    expect(known(sim, 0)).toEqual([1]);
    expect(known(sim, 1)).toEqual([0]);
  });
});
