// A torch that burns a web flares up (docs/design/senses.md): whoever can see its flame notes it
// anew, and takes it for a sign. Its own side is not surprised.
import type { RoomTreasure } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { type Command, createSim, describeSenses, type Sim, type SimEvent, step } from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { GOBLIN, RULES, source, spawn, WARRIOR } from '../fixtures';
import { block, slab } from '../walks';
import { known, put } from './scenes';

/** How far the goblin sees a flame. */
const FLAME = GOBLIN.sight.flame;
/** Long enough for it to have forgotten what it first saw. */
const CALM = 1800;
/** The ticks of burning, by `RULES`. */
const BURN = 18;

const FLOOR = slab(-10, 40, -10, 10, 0);
/** A wall between him who burns and a place behind it, at z = 6. */
const WALL = block(5, 6, 4, 9);
const RELIQUARY: RoomTreasure = { position: { x: 1, y: 0, z: 0 }, worth: 1 };
const interact: Command = { kind: 'interact', character: 0 };

interface Options {
  /** How far the goblin stands from the torch, along x. */
  readonly far: number;
  readonly boxes?: readonly Box[];
}

/**
 * The Warrior with a lit torch before a webbed reliquary, and a goblin that stands and does nothing,
 * far off in the dark and facing him.
 */
function scene({ far, boxes = [FLOOR, WALL] }: Options): Sim {
  return createSim({
    seed: 1,
    world: new FakeWorld(boxes),
    boxes,
    lights: [{ source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: 0 }],
    rules: RULES,
    characters: [spawn(WARRIOR, 0, 0, 0), spawn(GOBLIN, far + 0.25, 0, 180)],
    treasures: [RELIQUARY],
    webs: [{ over: 'treasure', thing: 0 }],
  });
}

const noted = (sim: Sim, observer: number) =>
  describeSenses(sim, observer).lights[0] ?? expect.fail();

/** Burns the web, and gives the tick on which it went and what the observers then told. */
function burn(sim: Sim): { at: number; noticed: (SimEvent & { kind: 'noticed' })[] } {
  for (let tick = 0; tick < BURN; tick += 1) step(sim, tick === 0 ? [interact] : []);
  step(sim);
  expect(sim.events.some(({ kind }) => kind === 'bared')).toBe(true);
  return { at: sim.tick, noticed: sim.events.filter((event) => event.kind === 'noticed') };
}

function run(sim: Sim, ticks: number): void {
  for (let tick = 0; tick < ticks; tick += 1) step(sim);
}

describe('the flare of a torch that burns a web', () => {
  it('is news again to one who reckons with the torch, and a sign to it', () => {
    const sim = scene({ far: FLAME - 0.5 });
    run(sim, CALM);
    expect(noted(sim, 1)).toMatchObject({ expected: true, tick: 1 });
    expect(known(sim, 1, 0).stage).toBe('unaware');

    const { at, noticed } = burn(sim);

    expect(noted(sim, 1)).toMatchObject({ expected: true, tick: at });
    expect(noticed).toEqual([{ kind: 'noticed', character: 1, other: 0, stage: 'suspicious' }]);
    expect(known(sim, 1, 0)).toMatchObject({ sense: 'sign', seen: false });
  });

  it('is seen no farther than a flame', () => {
    const sim = scene({ far: FLAME + 0.5 });
    run(sim, CALM);

    const { noticed } = burn(sim);

    expect(noted(sim, 1).tick).toBe(0);
    expect(noticed).toEqual([]);
  });

  it('is seen only with a line to it', () => {
    const sim = scene({ far: 10 });
    run(sim, CALM);
    // Behind the wall, which hides the torch from it.
    put(sim, 1, 10, 9);
    run(sim, 1);
    expect(noted(sim, 1)).toMatchObject({ expected: true, tick: 1 });

    const { noticed } = burn(sim);

    expect(noted(sim, 1)).toMatchObject({ expected: false, tick: 1 });
    expect(noticed).toEqual([]);
  });

  it('is no surprise to his own side', () => {
    const sim = createSim({
      seed: 1,
      world: new FakeWorld([FLOOR]),
      boxes: [FLOOR],
      lights: [{ source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: 0 }],
      rules: RULES,
      characters: [spawn(WARRIOR, 0, 0, 0), spawn(WARRIOR, 10, 0, 180)],
      treasures: [RELIQUARY],
      webs: [{ over: 'treasure', thing: 0 }],
    });
    run(sim, 10);

    const { noticed } = burn(sim);

    expect(noted(sim, 1)).toMatchObject({ expected: true, tick: 0 });
    expect(noticed).toEqual([]);
  });

  it('is of the web across a way as of one over a thing', () => {
    const boxes = [FLOOR, block(1, 1.3, -10, -1), block(1, 1.3, 1, 10)];
    const sim = createSim({
      seed: 1,
      world: new FakeWorld(boxes),
      boxes,
      lights: [{ source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: 0 }],
      rules: RULES,
      // It stands off the line of the gap, and sees the torch through it from the side.
      characters: [spawn(WARRIOR, 0, 0, 0), spawn(GOBLIN, -10, 0, 0)],
      areas: [
        { centre: { x: -15, y: 1.5, z: 0 }, size: { x: 32, y: 3, z: 20 } },
        { centre: { x: 21, y: 1.5, z: 0 }, size: { x: 40, y: 3, z: 20 } },
      ],
      doorways: [
        {
          centre: { x: 1.15, y: 1.5, z: 0 },
          size: { x: 0.3, y: 3, z: 2 },
          between: [0, 1],
          door: 'web',
        },
      ],
    });
    run(sim, CALM);
    expect(noted(sim, 1).tick).toBe(1);

    for (let tick = 0; tick <= BURN; tick += 1) step(sim, tick === 0 ? [interact] : []);

    expect(sim.events.some(({ kind }) => kind === 'burned')).toBe(true);
    expect(noted(sim, 1).tick).toBe(sim.tick);
  });
});
