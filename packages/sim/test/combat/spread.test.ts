// Fire that spreads (docs/design/light.md#things-that-burn): the heat of a fire warms what stands
// near it until it catches, a torch that comes down beside a thing sets it alight, and things that
// stand together share one light.
import type { RoomDoorway } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  burnableOf,
  type Command,
  createRecorder,
  createSim,
  describeSenses,
  doorOf,
  handOf,
  hashSim,
  type LightPlacement,
  replay,
  type Sim,
  step,
} from '../../src';
import { ignite } from '../../src/burnables';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { between, RUNS, source } from '../fixtures';
import { hashByBytes } from '../reference/hash-by-bytes';
import { block, slab } from '../walks';
import {
  barrel,
  boxOf,
  CAUGHT,
  DOOR,
  doorThing,
  FAR,
  FLOOR,
  ignited,
  interact,
  KINDLE,
  LASTS,
  type Options,
  pyre,
  scene,
  setup,
  SNUFF,
  spares,
  stageOf,
  WARMS,
} from './fire';
import { aim, GOBLIN, health, move, type Placed, run, use } from './fixtures';

const state = (sim: Sim, thing: number) => burnableOf(sim, thing) ?? expect.fail();
const drop: Command = { kind: 'drop', character: 0 };
const toss: Command = { kind: 'throw', character: 0 };

/** Barrels in a row away from the Warrior, so many metres apart, the first of them before him. */
const row = (count: number, apart: number, options: Options = {}): Sim =>
  scene([{}, FAR], {
    burnables: Array.from({ length: count }, (_, place) => barrel(1, place * apart)),
    ...options,
  });

/** Runs until the tick `tick`. */
const to = (sim: Sim, tick: number): void => {
  while (sim.tick < tick) step(sim);
};

describe('the heat of a fire', () => {
  it('sets a row alight from one end, each so long after the one before', () => {
    const sim = row(4, 1.4);
    const caught: number[] = [];
    run(sim, 1, interact(0));
    while (sim.tick < CAUGHT + 3 * WARMS) {
      step(sim);
      for (let thing = 0; thing < 4; thing += 1) {
        if (stageOf(sim, thing) === 'burning') caught[thing] ??= state(sim, thing).since;
      }
    }

    expect(caught).toEqual([CAUGHT, CAUGHT + WARMS, CAUGHT + 2 * WARMS, CAUGHT + 3 * WARMS]);
    expect(ignited(run(sim, 1))).toEqual([]);
    // Each burns for its own time from there.
    to(sim, CAUGHT + 3 * WARMS + LASTS);
    expect([0, 1, 2, 3].map((thing) => stageOf(sim, thing))).toEqual(Array(4).fill('burnt'));
  });

  it('is told of no hand: no event, and no noise', () => {
    const sim = row(2, 1.4);
    run(sim, 1, interact(0));
    to(sim, CAUGHT);

    const events = run(sim, WARMS);

    expect(stageOf(sim, 1)).toBe('burning');
    expect(ignited(events)).toEqual([]);
    expect(events.filter(({ kind }) => kind === 'refused')).toEqual([]);
    expect(sim.characters[0]?.noise).toBe(0);
  });

  it('reaches from middle to middle no further than the rules say', () => {
    for (const [apart, caught] of [
      [1.5, true],
      [1.6, false],
    ] as const) {
      const sim = row(2, apart);
      run(sim, 1, interact(0));
      to(sim, CAUGHT + LASTS);

      expect(state(sim, 1).stage === 'whole').toBe(!caught);
      // All of the heat that set it alight, or none.
      expect(state(sim, 1).warmth).toBe(caught ? 1 : 0);
    }
  });

  it('passes no stone', () => {
    const wall: Box = { centre: { x: 1, y: 1.5, z: 0.7 }, size: { x: 2, y: 3, z: 0.1 } };
    const sim = row(2, 1.4, { boxes: [FLOOR, wall] });
    run(sim, 1, interact(0));
    to(sim, CAUGHT + LASTS);

    expect(state(sim, 0).stage).toBe('burnt');
    expect(state(sim, 1)).toMatchObject({ stage: 'whole', warmth: 0 });
  });

  it('reaches to no other storey, over a ledge with a clear line or not', () => {
    // A gallery whose edge does not come between the two flames.
    const gallery = slab(2, 4, -2, 2, 3);
    for (const [y, x, caught] of [
      [3, 2.4, false],
      [1, 2.4, true],
    ] as const) {
      const sim = scene([{}, FAR], {
        boxes: [FLOOR, y === 3 ? gallery : slab(2, 4, -2, 2, 1)],
        burnables: [barrel(1), barrel(x, 0, y)],
      });
      run(sim, 1, interact(0));
      to(sim, CAUGHT + WARMS);

      expect(state(sim, 1).stage).toBe(caught ? 'burning' : 'whole');
    }
  });

  it('leaves a thing that was warmed to cool as fast, and to warm again from there', () => {
    const burnables = [barrel(1, 0, 0, { lasts: 0.5 }), barrel(1, 1.4), barrel(1, 2.8)];
    const sim = scene([{}, { z: 2.8 }, FAR], { torches: ['lit', 'lit'], burnables });
    const warmth = () => state(sim, 1).warmth * WARMS;
    run(sim, 1, interact(0));
    to(sim, 40);
    // The second Warrior sets the third alight, and it will heat the middle one from tick 102 on.
    run(sim, 1, interact(1));
    // The first burns from tick 61 to 91.
    to(sim, 91);
    expect(warmth()).toBe(30);
    to(sim, 101);
    expect(warmth()).toBe(20);

    to(sim, 101 + WARMS - 20 - 1);
    expect(state(sim, 1).stage).toBe('whole');
    step(sim);

    expect(state(sim, 1)).toMatchObject({ stage: 'burning', since: 141, warmth: 1 });
  });

  it('cools to nothing and no further', () => {
    const burnables = [barrel(1, 0, 0, { lasts: 0.5 }), barrel(1, 1.4)];
    const sim = scene([{}, FAR], { burnables });
    run(sim, 1, interact(0));
    to(sim, 91);
    expect(state(sim, 1).warmth).toBeGreaterThan(0);

    to(sim, 200);

    expect((sim as RunningSim).burnables?.warmth).toEqual([0, 0]);
  });

  it('warms no faster for two fires than for one', () => {
    const burnables = [barrel(1, -1.4), barrel(1, 0), barrel(1, 1.4)];
    const sim = scene([{ z: -1.4 }, { z: 1.4 }, FAR], { torches: ['lit', 'lit'], burnables });
    run(sim, 1, interact(0), interact(1));
    to(sim, CAUGHT + WARMS - 1);
    expect(state(sim, 1).stage).toBe('whole');

    step(sim);

    expect(state(sim, 1).stage).toBe('burning');
  });

  it('is the doing of whoever set the nearest of those fires alight', () => {
    for (const flipped of [false, true]) {
      // Two as near: the one by where it stands first. One nearer: that one.
      for (const [left, right, doer] of [
        [-1.4, 1.4, 0],
        [-1.4, 1.2, 1],
      ] as const) {
        const list = [barrel(1, left), barrel(1, 0), barrel(1, right)];
        const sim = scene([{ z: left }, { z: right }, FAR], {
          torches: ['lit', 'lit'],
          burnables: flipped ? list.toReversed() : list,
        });
        run(sim, 1, interact(0), interact(1));
        to(sim, CAUGHT + WARMS);

        expect((sim as RunningSim).burnables?.by[1]).toBe(doer);
      }
    }
  });

  it('comes from a pyre, and is nobody’s doing', () => {
    const sim = scene([{}, FAR], { torches: [], lights: [pyre(1, 1.4)], burnables: [barrel(1)] });
    to(sim, WARMS - 1);
    expect(state(sim, 0).stage).toBe('whole');

    step(sim);

    expect(state(sim, 0)).toMatchObject({ stage: 'burning', since: WARMS });
    expect((sim as RunningSim).burnables?.by[0]).toBe(-1);
    // Its spare light follows the pyre in the list.
    expect(sim.lights[1]).toMatchObject({ lit: true, litBy: null });
  });

  it('comes from no other light: not an unlit pyre, a brazier or a torch', () => {
    const brazier: LightPlacement = { source: source(), position: { x: 1, y: 1.7, z: 1 } };
    const sim = scene([{}, { z: -1, x: 1, facing: 90 }, FAR], {
      torches: ['lit', 'lit'],
      lights: [brazier, pyre(1, 1.4, false)],
      burnables: [barrel(1)],
    });

    to(sim, 600);

    expect(state(sim, 0)).toMatchObject({ stage: 'whole', warmth: 0 });
  });
});

describe('a torch that comes down', () => {
  /** The Warrior at the origin who aims far ahead and throws his torch there. */
  function thrown(burnables: ReturnType<typeof barrel>[], lit = true, at = 5): Sim {
    const sim = scene([{}, FAR], { torches: [lit ? 'lit' : 'unlit'], burnables });
    run(sim, 1, aim(0, at, 0), toss);
    to(sim, 120);
    return sim;
  }

  it('sets alight what it lands beside, for him who threw it', () => {
    const sim = thrown([barrel(5)]);

    expect(stageOf(sim)).toBe('burning');
    expect((sim as RunningSim).burnables?.by[0]).toBe(0);
    // On the tick on which it came down.
    expect(state(sim, 0).since).toBe((sim as RunningSim).lights[0]?.landedAt);
  });

  it('does nothing unlit, nor more than a metre off', () => {
    expect(stageOf(thrown([barrel(5)], false))).toBe('whole');
    // Short of it: the throw ends where he aims.
    expect(stageOf(thrown([barrel(5)], true, 3.9))).toBe('whole');
    expect(stageOf(thrown([barrel(5, 1.1)]))).toBe('whole');
    expect(stageOf(thrown([barrel(5, 0.9)]))).toBe('burning');
  });

  it('sets alight only the nearest, whichever is listed first', () => {
    // Further apart than heat goes.
    const pair = [barrel(5, 0.6), barrel(5, -0.95)];
    for (const burnables of [pair, pair.toReversed()]) {
      const sim = thrown(burnables);
      const caught = burnables.map((_, thing) => stageOf(sim, thing) === 'burning');

      expect(caught).toEqual(burnables.map((each) => each.position.z === 0.6));
    }
  });

  it('sets alight what it lies on', () => {
    const low = { ...barrel(5), height: 0.25 };
    const sim = scene([{}, FAR], { burnables: [low] });
    run(sim, 1, aim(0, 5, 0), toss);
    to(sim, 120);

    expect(sim.lights[0]?.position.y).toBeGreaterThan(0.25);
    expect(stageOf(sim)).toBe('burning');
  });

  it('does not set alight what stands on a floor far over it', () => {
    const gallery = slab(4, 6, -2, 2, 3);
    const sim = scene([{}, FAR], {
      boxes: [FLOOR, gallery],
      burnables: [barrel(5, 0, 3)],
    });
    run(sim, 1, aim(0, 5, 0), toss);
    to(sim, 120);

    expect(stageOf(sim)).toBe('whole');
  });

  it('sets alight when it is let fall, lit and not unlit', () => {
    for (const [torch, stage] of [
      ['lit', 'burning'],
      ['unlit', 'whole'],
    ] as const) {
      const sim = scene([{}, FAR], { torches: [torch] });
      run(sim, 1, drop);

      expect(stageOf(sim)).toBe(stage);
      expect(state(sim, 0).since).toBe(stage === 'burning' ? 1 : 0);
    }
  });

  /** A wall across the way at this x, from the floor up. */
  const wall = (x: number, top = 3): Box => ({
    centre: { x, y: top / 2, z: 0 },
    size: { x: 0.2, y: top, z: 8 },
  });
  /** A shut door in its place. */
  const door = (x: number, top = 3): RoomDoorway => ({
    centre: { x, y: top / 2, z: 0 },
    size: { x: 0.2, y: top, z: 8 },
    between: [0, 1],
    door: 'shut',
  });

  it('sets nothing alight through a wall or a shut door, thrown or let fall', () => {
    // The barrel stands close behind it, and the torch comes down close before it.
    for (const options of [{ boxes: [FLOOR, wall(5)] }, { doorways: [door(5)] }]) {
      const sim = scene([{}, FAR], { burnables: [barrel(5.55)], ...options });
      run(sim, 1, aim(0, 5.5, 0), toss);
      to(sim, 120);

      expect(sim.lights[0]?.position.x).toBeGreaterThan(4.55);
      expect(sim.lights[0]?.position.x).toBeLessThan(4.9);
      expect(stageOf(sim)).toBe('whole');
    }
    for (const options of [{ boxes: [FLOOR, wall(0.55)] }, { doorways: [door(0.55)] }]) {
      const sim = scene([{}, FAR], { burnables: [barrel(1.05)], ...options });
      run(sim, 1, drop);

      expect(sim.lights[0]).toMatchObject({ carriedBy: null, lit: true });
      expect(sim.lights[0]?.position.x).toBeGreaterThan(0.1);
      expect(stageOf(sim)).toBe('whole');
    }
  });

  it('sets alight over what is lower than its flame would be', () => {
    const sim = scene([{}, FAR], { burnables: [barrel(1.05)], boxes: [FLOOR, wall(0.55, 1)] });
    run(sim, 1, drop);

    expect(stageOf(sim)).toBe('burning');
  });

  it('sets alight when a door that it lay on goes, for him who had it last', () => {
    // One opens the door with a torch of his own. The other's lies on it.
    const sim = scene([{ x: -1 }, { x: -4 }, FAR], {
      torches: ['lit', 'lit'],
      doorways: [door(0, 1.2)],
      burnables: [barrel(0.8)],
    });
    run(sim, 1, { kind: 'drop', character: 1 });
    Object.assign((sim as RunningSim).lights[1]?.position ?? {}, { x: 0, y: 1.25, z: 0 });
    run(sim, 1, interact(0));
    while (doorOf(sim, 0)?.shut === true && sim.tick < 100) {
      expect(stageOf(sim)).toBe('whole');
      step(sim);
    }

    expect(sim.lights[1]?.position.y).toBeLessThan(0.5);
    expect(state(sim, 0)).toMatchObject({ stage: 'burning', since: sim.tick });
    expect((sim as RunningSim).burnables?.by[0]).toBe(1);
  });

  it('sets alight when he who dies lets it fall', () => {
    // With a last bit of health, in a pyre too far from the barrel to warm it.
    const sim = scene([{}, FAR], { lights: [pyre(-0.6)] });
    ((sim as RunningSim).combat[0] ?? expect.fail()).health = 1;
    while (sim.characters[0]?.dead === false && sim.tick < 120) step(sim);

    expect(sim.characters[0]?.dead).toBe(true);
    expect(state(sim, 0)).toMatchObject({ stage: 'burning', warmth: 0 });
    expect((sim as RunningSim).burnables?.by[0]).toBe(0);
  });

  it('gives a thing to the nearer of two that come down beside it, whoever is listed first', () => {
    const near: Placed = { x: 0.1 };
    const far: Placed = { x: 2.3, facing: 180 };
    for (const order of [
      [near, far],
      [far, near],
    ]) {
      const sim = scene([...order, FAR], { torches: ['lit', 'lit'] });

      run(sim, 1, drop, { kind: 'drop', character: 1 });

      expect((sim as RunningSim).burnables?.by[0]).toBe(order.indexOf(near));
    }
  });
});

describe('the light of things that stand together', () => {
  /** A lone Warrior per barrel, all pressing at once, a barrel a metre before each. */
  function together(at: readonly number[], options: Options = {}): Sim {
    const sim = scene([...at.map((z): Placed => ({ z })), FAR], {
      torches: at.map(() => 'lit' as const),
      burnables: at.map((z) => barrel(1.4, z)),
      ...options,
    });
    run(sim, CAUGHT, ...at.map((_, id) => interact(id)));
    return sim;
  }
  const lights = (sim: Sim, count: number) =>
    Array.from({ length: count }, (_, thing) => state(sim, thing).light);
  const lent = (sim: Sim, thing = 0) => sim.lights[state(sim, thing).light] ?? expect.fail();

  it('is shared by one that catches within 2.5 m of its thing', () => {
    const sim = together([0, 2]);

    expect(lights(sim, 2)).toEqual([2, 2]);
    expect(spares(sim, 2).map(({ lit }) => lit)).toEqual([true, false, false]);
    // By the flame of the first by where it stands.
    expect(lent(sim).position).toEqual({ x: 1.4, y: 1.6, z: 0 });
  });

  it('is not shared past that, through a wall or with another storey', () => {
    expect(lights(together([0, 2.6]), 2)).toEqual([2, 3]);
    const wall: Box = { centre: { x: 1.4, y: 1.5, z: 1 }, size: { x: 2, y: 3, z: 0.1 } };
    expect(lights(together([0, 2], { boxes: [FLOOR, wall] }), 2)).toEqual([2, 3]);
    // The second stands with its Warrior on a dais, its flame 1.5 m over that of the first.
    const sim = scene([{}, { z: 2, y: 1.5 }, FAR], {
      torches: ['lit', 'lit'],
      boxes: [FLOOR, slab(-0.5, 2, 1, 3, 1.5)],
      burnables: [barrel(1.4), barrel(1.4, 2, 1.5)],
    });
    run(sim, CAUGHT, interact(0), interact(1));
    expect(lights(sim, 2)).toEqual([2, 3]);
  });

  it('grows with their number to no more than twice that of one, and its reach with it', () => {
    // A pyre warms them all at once, and each is within 2.5 m of the first by where it stands.
    const spots = [
      [0, 0],
      [1, -1.2],
      [1, 1.2],
      [2, 0],
      [1.8, 1],
    ] as const;
    for (const [count, swell] of [
      [1, 1],
      [2, 1.35],
      [3, 1.7],
      [4, 2],
      [5, 2],
    ] as const) {
      const sim = scene([FAR], {
        torches: [],
        lights: [pyre(1)],
        burnables: spots.slice(0, count).map(([x, z]) => barrel(x, z)),
      });
      to(sim, WARMS + 90);

      const light = lent(sim);
      expect(light.source.brightness).toBeCloseTo(0.8 * swell);
      expect(light.source.reach).toBeCloseTo(8 * swell);
      expect(light.brightness).toBeCloseTo(0.8 * swell);
    }
  });

  it('grows and shrinks a little each tick', () => {
    const sim = together([0, 2]);

    expect(lent(sim).source.brightness).toBeCloseTo(0.8 * (1 + 0.7 / 60));
  });

  /** A crate that burns the longer of the two, 2 m from a barrel that is the light's first thing. */
  function pair(): Sim {
    const burnables = [barrel(1.4, 0, 0, { lasts: 1 }), barrel(1.4, 2, 0, { lasts: 4 })];
    return together([0, 2], { burnables });
  }

  it('goes on to another when its thing is burnt, at a set speed and without a jump', () => {
    const sim = pair();
    // The first is burnt after 60 ticks of burning.
    to(sim, CAUGHT + 59);
    expect(lent(sim, 1).position.z).toBe(0);

    step(sim);

    expect(stageOf(sim, 0)).toBe('burnt');
    expect(state(sim, 1).light).toBe(2);
    expect(sim.lights[2]).toMatchObject({ lit: true, litBy: 1 });
    expect(sim.lights[2]?.position.z).toBeCloseTo(0.05);
    to(sim, CAUGHT + 60 + 19);
    expect(sim.lights[2]?.position.z).toBeCloseTo(1);
    to(sim, CAUGHT + 60 + 50);
    expect(sim.lights[2]?.position).toEqual({ x: 1.4, y: 1.6, z: 2 });
    // Alone again, and as bright as one.
    expect(sim.lights[2]?.source.brightness).toBeCloseTo(0.8);
  });

  it('goes on to the one that will burn the longest', () => {
    const burnables = [
      barrel(1.4, 0, 0, { lasts: 1 }),
      barrel(1.4, -2, 0, { lasts: 2 }),
      barrel(1.4, 2, 0, { lasts: 4 }),
    ];
    for (const list of [burnables, burnables.toReversed()]) {
      const sim = scene([{}, { z: -2 }, { z: 2 }, FAR], {
        torches: ['lit', 'lit', 'lit'],
        burnables: list,
      });
      // The middle one first, so that the light is by it.
      run(sim, 2, interact(0));
      run(sim, 1, interact(1), interact(2));
      to(sim, CAUGHT + 62 + 60);

      expect(sim.lights[3]?.position.z).toBe(2);
    }
  });

  /**
   * Three in a row 2 m apart, the middle one of which burns out first and the first of which lasts:
   * the light goes on to that, and the third is 4 m from it.
   */
  function left(count = 3, more: readonly number[] = []): Sim {
    const lasts = [6, 1, 4];
    const at = [-2, 0, 2].slice(0, count).concat(more);
    const sim = scene([...at.map((z): Placed => ({ z })), FAR], {
      torches: at.map(() => 'lit' as const),
      burnables: at.map((z, place) => barrel(1.4, z, 0, { lasts: lasts[place] ?? 6 })),
    });
    // The middle one first, so that the light is by it.
    run(sim, 2, interact(1));
    run(sim, 1, ...at.flatMap((_, id) => (id === 1 ? [] : [interact(id)])));
    to(sim, CAUGHT + 30);
    return sim;
  }

  it('lets go of one from which it goes too far on, which gets a free one of its own', () => {
    const sim = left();
    expect(lights(sim, 3)).toEqual([3, 3, 3]);

    to(sim, CAUGHT + 60);

    expect(lights(sim, 3)).toEqual([3, -1, 4]);
    expect(sim.lights[4]).toMatchObject({
      lit: true,
      litBy: 2,
      position: { x: 1.4, y: 1.6, z: 2 },
    });
    to(sim, CAUGHT + 180);
    // Each alone at its own.
    expect(sim.lights[3]?.position.z).toBe(-2);
    expect(sim.lights[3]?.source.brightness).toBeCloseTo(0.8);
  });

  it('leaves that one without where none is free', () => {
    const sim = left(3, [8, 12]);
    expect(lights(sim, 5)).toEqual([5, 5, 5, 6, 7]);

    to(sim, CAUGHT + 60);

    expect(lights(sim, 5)).toEqual([5, -1, -1, 6, 7]);
    to(sim, CAUGHT + 180);
    expect(stageOf(sim, 2)).toBe('burning');
    expect(state(sim, 2).light).toBe(-1);
  });

  it('is news once to one who sees it go on, and not again for each metre', () => {
    const sim = scene([{}, { z: 2 }, { x: 8, stats: GOBLIN, facing: 180 }], {
      torches: ['lit', 'lit'],
      burnables: [barrel(1.4, 0, 0, { lasts: 1 }), barrel(1.4, 2, 0, { lasts: 4 })],
    });
    run(sim, CAUGHT, interact(0), interact(1));
    const noted = () => describeSenses(sim, 2).lights[2] ?? expect.fail();
    step(sim);
    const { tick } = noted();
    expect(tick).toBeGreaterThan(0);

    to(sim, CAUGHT + 60 + 50);

    expect(sim.lights[2]?.position.z).toBe(2);
    expect(noted()).toMatchObject({ tick, z: 2, seenAt: sim.tick });
  });

  it('is given back when the last of them is burnt, and lent again', () => {
    const sim = pair();
    to(sim, CAUGHT + 4 * 60);

    expect(spares(sim, 2).map(({ lit, brightness }) => [lit, brightness])).toEqual([
      [false, 0],
      [false, 0],
      [false, 0],
    ]);
    expect([0, 1].map((thing) => state(sim, thing).light)).toEqual([-1, -1]);
    expect((sim as RunningSim).flames).toMatchObject({ host: [-1, -1, -1], swell: [1, 1, 1] });
  });

  it('leaves a fourth group without one, which never gets one', () => {
    const sim = together([0, 3, 6, 9]);
    expect(lights(sim, 4)).toEqual([4, 5, 6, -1]);

    to(sim, CAUGHT + LASTS - 1);

    expect(stageOf(sim, 3)).toBe('burning');
    expect(state(sim, 3).light).toBe(-1);
  });

  it('lends the same, whatever the order of the list', () => {
    const at = [0, 2, 6, 9, 12];
    const lentBy = (order: readonly number[]) => {
      const sim = scene([...at.map((z): Placed => ({ z })), FAR], {
        torches: at.map(() => 'lit' as const),
        burnables: order.map((z) => barrel(1.4, z)),
      });
      run(sim, CAUGHT + 30, ...at.map((_, id) => interact(id)));
      return {
        things: at.map((z) => state(sim, order.indexOf(z)).light),
        lights: spares(sim, at.length).map(({ position, brightness }) => [
          { ...position },
          brightness,
        ]),
      };
    };

    expect(lentBy(at.toReversed())).toEqual(lentBy(at));
  });
});

/** Places on a grid of a metre, the Warrior at the origin left out. */
const SPOTS = Array.from({ length: 35 }, (_, place) => ({
  x: 1 + (place % 5),
  z: Math.floor(place / 5) - 3,
}));

describe('a torch that is lit at what burns', () => {
  const RELIT = 30;
  /** One who has set the first of two alight, 2 m apart, and one with a dark torch by the second. */
  function shared(lasts: readonly [number, number] = [4, 4]): Sim {
    const sim = scene([{}, { z: 2 }, { x: 2.4, z: 2, facing: 180 }, FAR], {
      torches: ['lit', 'lit', 'unlit'],
      burnables: [barrel(1.4, 0, 0, { lasts: lasts[0] }), barrel(1.4, 2, 0, { lasts: lasts[1] })],
    });
    run(sim, CAUGHT, interact(0), interact(1));
    step(sim);
    return sim;
  }

  it('is lit at each that shares a light, and not only where that stands', () => {
    const sim = shared();
    expect(sim.lights[3]?.position.z).toBe(0);
    expect(handOf(sim, 2)).toEqual({ work: 'relightAt', thing: 1 });

    const events = run(sim, RELIT + 60, interact(2));

    expect(sim.lights[2]).toMatchObject({ lit: true, carriedBy: 2 });
    expect(events.map(({ kind }) => kind)).toContain('kindled');
    expect(handOf(sim, 2).work).toBe('none');
  });

  it('is lit at one that has no light', () => {
    const at = [0, 3, 6, 9];
    const sim = scene([...at.map((z): Placed => ({ z })), { x: 2.4, z: 9, facing: 180 }, FAR], {
      torches: [...at.map(() => 'lit' as const), 'unlit'],
      burnables: at.map((z) => barrel(1.4, z)),
    });
    run(sim, CAUGHT, ...at.map((_, id) => interact(id)));
    step(sim);

    expect(state(sim, 3).light).toBe(-1);
    expect(handOf(sim, 4)).toEqual({ work: 'relightAt', thing: 3 });
  });

  it('is not lit where a light goes by, nor at one that burns out meanwhile', () => {
    // The light is on its way from the first to the second, and he stands by the first.
    const gone = scene([{}, { z: 2 }, { x: 2.4, z: 0, facing: 180 }, FAR], {
      torches: ['lit', 'lit', 'unlit'],
      burnables: [barrel(1.4, 0, 0, { lasts: 1 }), barrel(1.4, 2, 0, { lasts: 4 })],
    });
    run(gone, CAUGHT, interact(0), interact(1));
    to(gone, CAUGHT + 61);
    expect(gone.lights[3]?.position.z).toBeLessThan(0.2);
    // There is no fire for his dark torch, so only his flint is left.
    expect(handOf(gone, 2).work).toBe('flintTorch');

    const sim = shared([1, 1]);
    to(sim, CAUGHT + 55);
    run(sim, 1, interact(2));
    to(sim, CAUGHT + 200);
    expect(sim.lights[2]?.lit).toBe(false);
  });
});

describe('any fire', () => {
  const things = fc
    .uniqueArray(fc.constantFrom(...SPOTS), {
      minLength: 2,
      maxLength: 7,
      selector: ({ x, z }) => `${String(x)} ${String(z)}`,
    })
    .map((spots) => spots.map(({ x, z }) => barrel(x, z)));
  const command = fc.oneof(
    { weight: 3, arbitrary: fc.constant(interact(0)) },
    { weight: 1, arbitrary: fc.constant(drop) },
    { weight: 1, arbitrary: fc.constant(toss) },
    { weight: 2, arbitrary: between(-3, 3).map((x) => move(0, x, 1)) },
    { weight: 1, arbitrary: between(-3, 3).map((z) => move(0, 0, z)) },
    { weight: 1, arbitrary: between(-3, 5).map((x) => aim(0, x, 1)) },
  );
  const script = fc.array(fc.tuple(command, fc.integer({ min: 1, max: 80 })), { maxLength: 8 });

  it('is out after the fuel of all things and their warming, and burns nothing twice', async () => {
    await fc.assert(
      fc.property(things, script, (burnables, commands) => {
        const sim = scene([{}, FAR], { burnables });
        const stages = burnables.map(() => 'whole');
        const check = (): void => {
          for (let thing = 0; thing < burnables.length; thing += 1) {
            const stage = state(sim, thing).stage;
            const before = stages[thing];
            if (stage === before) continue;
            // Whole, then burning, then burnt, and never back.
            expect([before, stage]).toEqual(
              before === 'whole' ? ['whole', 'burning'] : ['burning', 'burnt'],
            );
            stages[thing] = stage;
          }
        };
        for (const [given, ticks] of commands) {
          step(sim, [given]);
          check();
          for (let tick = 1; tick < ticks; tick += 1) {
            step(sim);
            check();
          }
        }
        // The last command's work or throw, and then one thing after another at the slowest.
        const bound = sim.tick + KINDLE + 60 + burnables.length * (WARMS + LASTS);
        while (sim.tick < bound) {
          step(sim);
          check();
        }
        expect(stages).not.toContain('burning');
        expect(spares(sim, 1).every(({ lit }) => !lit)).toBe(true);
      }),
      { ...RUNS, numRuns: 60 },
    );
  });

  // A Rogue who may snuff without rest or cost, and does so at any of them at any time.
  const ready = { ...SNUFF, windup: 0.1, recovery: 0.1, energy: 0, cooldown: 0 };
  const rogue: Placed = { skills: [ready], x: -2 };
  const snuffAt = fc.nat({ max: 6 }).map((place) => ({ snuff: place }));

  it('burns nothing for longer than its fuel, however often it is put out', async () => {
    const steps = fc.array(
      fc.tuple(
        fc.oneof(
          { weight: 1, arbitrary: command },
          { weight: 2, arbitrary: snuffAt },
          { weight: 1, arbitrary: fc.constant(interact(0)) },
        ),
        fc.integer({ min: 1, max: 80 }),
      ),
      { maxLength: 16 },
    );
    await fc.assert(
      fc.property(things, steps, (burnables, commands) => {
        const sim = scene([{}, rogue, FAR], { burnables });
        const burned = burnables.map(() => 0);
        const fuel = burnables.map(() => LASTS);
        const tick = (given: Command[] = []): void => {
          step(sim, given);
          for (let thing = 0; thing < burnables.length; thing += 1) {
            const { stage, fuel: left } = state(sim, thing);
            if (stage === 'burning') burned[thing] = (burned[thing] ?? 0) + 1;
            // Its fuel never rises, and it has burnt no more ticks than it has lost of it. One that
            // burns still owes the tick on which it caught.
            const paid = LASTS - left + (stage === 'burning' ? 1 : 0);
            if (left > (fuel[thing] ?? 0) || (burned[thing] ?? 0) > paid) {
              expect.fail(`thing ${String(thing)} at tick ${String(sim.tick)}`);
            }
            fuel[thing] = left;
          }
        };
        for (const [given, ticks] of commands) {
          if ('snuff' in given) {
            const { x, z } = burnables[given.snuff % burnables.length]?.position ?? expect.fail();
            tick([aim(1, x, z), use(1, ready)]);
          } else tick([given]);
          for (let after = 1; after < ticks; after += 1) tick();
        }
        // The last command's work or throw, and then one thing after another at the slowest.
        const bound = sim.tick + KINDLE + 60 + burnables.length * (WARMS + LASTS);
        while (sim.tick < bound) tick();
        expect(burnables.map((_, thing) => stageOf(sim, thing))).not.toContain('burning');
        expect(spares(sim, 1).every(({ lit }) => !lit)).toBe(true);
      }),
      { ...RUNS, numRuns: 80 },
    );
  });

  it('goes the same whichever way round the things are listed', async () => {
    await fc.assert(
      fc.property(things, script, (burnables, commands) => {
        const forth = scene([{}, FAR], { burnables });
        const back = scene([{}, FAR], { burnables: burnables.toReversed() });
        const seen = (sim: Sim, flipped: boolean) => {
          const all = burnables.map((_, thing) => {
            const { stage, since: at, fuel, light, warmth } = state(sim, thing);
            return { stage, at, fuel, light, warmth };
          });
          return {
            things: flipped ? all.toReversed() : all,
            lights: sim.lights.map(({ position, brightness }) => [{ ...position }, brightness]),
            by: flipped
              ? (sim as RunningSim).burnables?.by.toReversed()
              : (sim as RunningSim).burnables?.by,
            characters: sim.characters.map(({ id, position }) => [
              { ...position },
              health(sim, id),
            ]),
          };
        };
        for (const [given, ticks] of [...commands, [interact(0), 400] as const]) {
          step(forth, [given]);
          step(back, [given]);
          for (let tick = 1; tick < ticks; tick += 1) {
            step(forth);
            step(back);
          }
          expect(seen(back, true)).toEqual(seen(forth, false));
        }
      }),
      { ...RUNS, numRuns: 40 },
    );
  });
});

describe('the run of a fire that spreads', () => {
  it('has the heat, the lights and whose they are in its hash', () => {
    const sim = row(3, 1.4) as RunningSim;
    run(sim, CAUGHT + 20, interact(0));
    const { burnables, flames } = sim;
    if (!burnables || !flames) throw new Error('There is nothing that burns');
    const whole = hashSim(sim);
    expect(whole).toBe(hashByBytes(sim));

    for (const numbers of [burnables.warmth, flames.host, flames.swell]) {
      const was = numbers[1] ?? expect.fail();
      numbers[1] = was + 1;
      expect(hashSim(sim)).not.toBe(whole);
      numbers[1] = was;
    }
  });

  it('comes out the same replayed, and taken up in the middle of a smoulder', () => {
    const made = setup([{}, { stats: GOBLIN, x: 15, z: 15 }], {
      burnables: [barrel(1), barrel(1, 1.4), barrel(1, 2.8)],
    });
    const sim = createSim({ ...made, world: new FakeWorld(made.boxes) });
    const recorder = createRecorder('test', made);
    const tick = (given: Command[] = []) => {
      step(sim, given);
      recorder.note(sim, given);
    };
    tick([interact(0)]);
    while (sim.tick < CAUGHT + 30) tick();
    const smouldering = recorder.file(sim);
    expect(state(sim, 1).warmth).toBe(0.5);
    while (sim.tick < CAUGHT + 3 * WARMS + LASTS) tick();
    const file = recorder.file(sim);

    expect(replay(file, new FakeWorld(made.boxes)).differsAt).toBeNull();
    const resumed = replay(smouldering, new FakeWorld(made.boxes));
    expect(resumed.differsAt).toBeNull();
    expect(state(resumed.sim, 1).warmth).toBe(0.5);
    to(resumed.sim, sim.tick);
    expect(hashSim(resumed.sim)).toBe(hashSim(sim));
  });
});

describe('doors among the things of a fire', () => {
  /** Two doorways in a wall along x = 5, a metre apart. */
  const doorways: RoomDoorway[] = [-1.5, 1.5].map((z) => ({
    centre: { x: 5, y: 1.5, z },
    size: { x: 0.3, y: 3, z: 2 },
    between: [0, 1],
    door: 'shut',
  }));
  const WALL = [block(4.85, 5.15, -10, -2.45), block(4.85, 5.15, -0.55, 0.55)];
  const BY_THEM = [barrel(4, -1), barrel(4, 1), barrel(6, -2), barrel(6, 2), barrel(3, 1)] as const;

  it('ends, and a door is open once its fuel is gone and never before', async () => {
    const lit = fc.uniqueArray(fc.nat({ max: BY_THEM.length + 1 }), { minLength: 1 });
    await fc.assert(
      fc.property(lit, (first) => {
        const burnables = [...BY_THEM, ...doorways.map(doorThing)];
        const sim = scene([{}, FAR], {
          burnables,
          doorways,
          boxes: [FLOOR, ...WALL, block(4.85, 5.15, 2.45, 10), ...BY_THEM.map(boxOf)],
          solid: false,
        });
        first.forEach((thing) => {
          ignite(sim as RunningSim, thing, -1);
        });
        const slowest = DOOR.lasts * 60 + DOOR.warms * 60;
        for (let tick = 0; tick < burnables.length * slowest; tick += 1) {
          step(sim);
          for (let door = 0; door < doorways.length; door += 1) {
            const { stage, fuel } = state(sim, BY_THEM.length + door);
            if (doorOf(sim, door)?.shut !== fuel > 0 || (stage === 'burnt') !== (fuel === 0)) {
              expect.fail(`door ${String(door)} at tick ${String(sim.tick)}`);
            }
          }
        }
        expect(burnables.map((_, thing) => stageOf(sim, thing))).not.toContain('burning');
      }),
      { ...RUNS, numRuns: 25 },
    );
  });
});
