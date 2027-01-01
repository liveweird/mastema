// A blow that scatters a burning barrel or crate (docs/design/light.md#things-that-burn): it is burnt
// out at once, and everyone near its flame burns.
import type { Character, RoomDoorway } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { burnableOf, createSim, hashSim, type Sim, step } from '../../src';
import { ignite } from '../../src/burnables';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { ARCHER, SHOT } from '../projectiles/fixtures';
import { ARCHERY_BY_FIRE } from '../projectiles/lit';
import { block, slab } from '../walks';
import {
  barrel,
  burns,
  doorThing,
  FAR,
  FLOOR,
  kindle,
  type Options,
  scene,
  setup,
  stageOf,
  type Told,
} from './fire';
import {
  aim,
  CLEAVE,
  dodge,
  GOBLIN,
  guard,
  ofKind,
  type Placed,
  RULES,
  run,
  STAB,
  use,
  WARRIOR,
} from './fixtures';

/** The ticks from the command of a Cleave to the first on which it can hit. */
const SWING = 28;

/** A friend of the striker's, who is in no blow of his. */
const friend = (x: number, z: number, rest: Placed = {}): Placed => ({ x, z, ...rest });

/**
 * The barrel of `options`, alight, with a Warrior at the origin who has no torch and faces it. Others
 * stand as given.
 */
function alight(others: readonly Placed[] = [], options: Options = {}): Sim {
  const sim = scene([{}, ...others, FAR], {
    torches: [null],
    burnables: [barrel(1.4)],
    ...options,
  });
  for (let thing = 0; burnableOf(sim, thing); thing += 1) kindle(sim, thing);
  run(sim, 1);
  return sim;
}

const cleave = (sim: Sim, ticks = 40): Told => run(sim, ticks, use(0, CLEAVE));
const scattered = (events: Told) => ofKind(events, 'scattered');
/** The ids of whom the scatter has set alight, in order. */
const taken = (events: Told) =>
  ofKind(events, 'afflicted')
    .filter(({ effect }) => effect === 'burning')
    .map(({ character }) => character)
    .sort((a, b) => a - b);

describe('a blow at a thing that burns', () => {
  it('burns it out on the first tick on which it can hit, and tells it once', () => {
    const sim = alight();
    const from = sim.tick;

    const events = cleave(sim);

    expect(scattered(events)).toEqual([
      {
        kind: 'scattered',
        character: 0,
        thing: 0,
        noise: RULES.senses.noise.fighting,
        at: { ...sim.characters[0]?.position },
        tick: from + SWING,
      },
    ]);
    expect(burnableOf(sim, 0)).toMatchObject({
      stage: 'burnt',
      fuel: 0,
      since: from + SWING,
      light: -1,
      scattered: true,
    });
  });

  it('leaves one that is whole and one that is burnt', () => {
    const whole = scene([{}, FAR], { torches: [null], burnables: [barrel(1.4)] });
    expect(scattered(cleave(whole))).toEqual([]);
    expect(stageOf(whole)).toBe('whole');

    const out = alight([], { burnables: [barrel(1.4, 0, 0, { lasts: 0.5 })] });
    run(out, 60);
    const before = { ...burnableOf(out, 0) };
    expect(scattered(cleave(out))).toEqual([]);
    expect(burnableOf(out, 0)).toMatchObject({
      stage: 'burnt',
      since: before.since,
      scattered: false,
    });
  });

  it('leaves a thing whose kind does not scatter, and a burning door', () => {
    const kept = alight([], { burnables: [barrel(1.4, 0, 0, { scatter: null })] });
    expect(scattered(cleave(kept))).toEqual([]);
    expect(stageOf(kept)).toBe('burning');

    const doorway: RoomDoorway = {
      centre: { x: 1.4, y: 1.5, z: 0 },
      size: { x: 0.3, y: 3, z: 2 },
      between: [0, 1],
      door: 'shut',
    };
    const door = alight([], {
      burnables: [doorThing(doorway)],
      doorways: [doorway],
      solid: false,
    });
    expect(scattered(cleave(door))).toEqual([]);
    expect(stageOf(door)).toBe('burning');
  });

  it('is of any blow that harms: a goblin, whose middle is lower than the barrel is high', () => {
    const sim = scene([{ stats: GOBLIN }, FAR], { torches: [null], burnables: [barrel(1.2)] });
    kindle(sim);
    run(sim, 1);

    expect(scattered(run(sim, 40, use(0, STAB)))).toHaveLength(1);
    expect(stageOf(sim)).toBe('burnt');
  });

  it.each([0, 45, 90, 135, 180, 225, 270, 315])(
    'is of one who stands %d degrees round it, lower in his middle than it is high',
    (degrees) => {
      const way = (degrees * Math.PI) / 180;
      const goblin: Placed = {
        stats: GOBLIN,
        x: 1.2 - 1.2 * Math.cos(way),
        z: -1.2 * Math.sin(way),
        facing: degrees,
      };
      const sim = scene([goblin, FAR], { torches: [null], burnables: [barrel(1.2)] });
      kindle(sim);
      run(sim, 1);

      expect(scattered(run(sim, 40, use(0, STAB)))).toHaveLength(1);
    },
  );

  it('is not over a parapet 1 m high, which stops a blow', () => {
    for (const striker of [{}, { stats: GOBLIN, x: 0.2 }]) {
      const sim = scene([striker, FAR], {
        torches: [null],
        boxes: [FLOOR, block(0.7, 0.9, -2, 2, 1)],
        burnables: [barrel(1.4)],
      });
      kindle(sim);
      run(sim, 1);

      const events = run(sim, 40, use(0, striker.stats ? STAB : CLEAVE));

      expect(scattered(events)).toEqual([]);
      expect(stageOf(sim)).toBe('burning');
    }
  });

  it('is of one on a ledge as high as a blow reaches, and of none higher', () => {
    for (const [height, reached] of [
      [1.1, 1],
      [1.3, 0],
    ] as const) {
      const ledge = block(1, 3, -1, 1, height);
      const sim = alight([], { boxes: [FLOOR, ledge], burnables: [barrel(1.4, 0, height)] });

      expect(scattered(cleave(sim)), `on ${String(height)} m`).toHaveLength(reached);
    }
  });

  it('is not of an arrow', () => {
    const sim = scene([{ stats: ARCHER, skills: [SHOT] }, FAR], {
      torches: [null],
      rules: ARCHERY_BY_FIRE,
      burnables: [barrel(3)],
    });
    kindle(sim);
    run(sim, 1);

    const events = run(sim, 90, aim(0, 3, 0), use(0, SHOT));

    expect(ofKind(events, 'loosed')).toHaveLength(1);
    expect(scattered(events)).toEqual([]);
    expect(stageOf(sim)).toBe('burning');
  });

  it('is not of a blow that does not reach it, or that has a wall or another storey between', () => {
    const far = alight([], { burnables: [barrel(2.7)] });
    expect(scattered(cleave(far))).toEqual([]);

    const wall = block(0.7, 0.9, -2, 2);
    const walled = alight([], { boxes: [FLOOR, wall] });
    expect(scattered(cleave(walled))).toEqual([]);
    expect(stageOf(walled)).toBe('burning');

    const ledge = slab(1, 2, -1, 1, 1.5);
    const above = alight([], { boxes: [FLOOR, ledge], burnables: [barrel(1.4, 0, 1.5)] });
    expect(scattered(cleave(above))).toEqual([]);
    expect(stageOf(above)).toBe('burning');
  });
});

describe('what a scattered thing sets alight', () => {
  it('is everyone within 2 m of its flame, seen from above', () => {
    const sim = alight([friend(1.4, 1.9), friend(1.4, -2.1)]);

    const events = cleave(sim);

    expect(taken(events)).toEqual([0, 1]);
    expect(burns(sim, 1)).toBe(true);
    expect(burns(sim, 2)).toBe(false);
    expect(ofKind(events, 'afflicted').find(({ character }) => character === 1)).toMatchObject({
      by: 0,
      tick: scattered(events)[0]?.tick,
    });
  });

  it('is the striker within 2 m of it, and not beyond', () => {
    for (const [x, caught] of [
      [1.6, true],
      [2.2, false],
    ] as const) {
      const sim = alight([], { burnables: [barrel(x)] });

      expect(scattered(cleave(sim))).toHaveLength(1);
      expect(burns(sim, 0), `at ${String(x)} m`).toBe(caught);
    }
  });

  it('is nobody beyond a wall, a shut door or a floor', () => {
    const wall = block(0.4, 2.4, 0.9, 1.1);
    const walled = alight([friend(1.4, 1.6)], { boxes: [FLOOR, wall] });
    expect(taken(cleave(walled))).toEqual([0]);

    const doorway: RoomDoorway = {
      centre: { x: 1.4, y: 1.5, z: 1 },
      size: { x: 2, y: 3, z: 0.3 },
      between: [0, 1],
      door: 'shut',
    };
    const made = setup([{}, friend(1.4, 1.6), FAR], {
      torches: [null],
      burnables: [barrel(1.4)],
      doorways: [doorway],
    });
    const areas = [
      { centre: { x: 0, y: 1.5, z: -9.5 }, size: { x: 40, y: 5, z: 21 } },
      { centre: { x: 0, y: 1.5, z: 10.5 }, size: { x: 40, y: 5, z: 19 } },
    ];
    const shut = createSim({ ...made, areas, world: new FakeWorld(made.boxes) });
    kindle(shut);
    run(shut, 1);
    expect(taken(cleave(shut))).toEqual([0]);

    const gallery: Box = slab(2, 5, -1, 1, 3.2);
    const upper = alight([friend(2.9, 0, { y: 3.2 })], { boxes: [FLOOR, gallery] });
    expect(taken(cleave(upper))).toEqual([0]);
  });

  it('is nobody whose body the flame does not reach in height', () => {
    // The striker and the barrel stand on a platform, and the friend below beside its edge, with
    // a clear line to the flame 1.6 m over it.
    for (const [height, caught] of [
      [2, [0, 1]],
      [2.6, [0]],
    ] as const) {
      const sim = scene([{ y: height }, friend(3.3, 0), FAR], {
        torches: [null],
        boxes: [FLOOR, slab(-3, 1.8, -2, 2, height)],
        burnables: [barrel(1.4, 0, height)],
      });
      kindle(sim);
      run(sim, 1);

      expect(taken(cleave(sim)), `on ${String(height)} m`).toEqual(caught);
    }
  });

  it('passes through a guard, and not through the harmless time of a dodge', () => {
    const guarded = alight([friend(1.4, 1.5)]);
    run(guarded, 2, guard(1));
    expect(taken(cleave(guarded))).toEqual([0, 1]);

    const dodged = alight([friend(1.4, 1)]);
    run(dodged, SWING - 3, use(0, CLEAVE));
    const events = run(dodged, 3, dodge(1));

    expect(scattered(events)).toHaveLength(1);
    expect(taken(events)).toEqual([0]);
  });

  it('is nobody whom a blow of the same tick has felled', () => {
    const weak: Character = { ...GOBLIN, health: 5 };
    const sim = alight([{ stats: weak, x: 1.2, z: 1, facing: 180 }]);

    const events = cleave(sim);

    expect(ofKind(events, 'died')).toMatchObject([{ character: 1 }]);
    expect(ofKind(events, 'died')[0]?.tick).toBe(scattered(events)[0]?.tick);
    expect(taken(events)).toEqual([0]);
  });

  it('is no other thing, and a neighbour that was warming cools', () => {
    const sim = scene([{}, FAR], {
      torches: [null],
      burnables: [barrel(1.4), barrel(2.7, 0, 0, { warms: 3 })],
    });
    kindle(sim);
    run(sim, 30);
    const warm = burnableOf(sim, 1)?.warmth ?? 0;
    expect(warm).toBeGreaterThan(0);

    const events = cleave(sim);

    expect(scattered(events)).toMatchObject([{ thing: 0 }]);
    expect(burnableOf(sim, 1)?.warmth ?? 0).toBeLessThan(warm + SWING / 180);
    run(sim, 600);
    expect(stageOf(sim, 1)).toBe('whole');
    expect(burnableOf(sim, 1)?.warmth).toBe(0);
  });
});

describe('a web that the same blow cuts', () => {
  it('still stops the embers, for it falls after the thing is scattered', () => {
    const doorway: RoomDoorway = {
      centre: { x: 1.4, y: 1.5, z: 1 },
      size: { x: 2, y: 3, z: 0.3 },
      between: [0, 1],
      door: 'web',
    };
    const made = setup([{}, friend(1.4, 1.7), FAR], {
      torches: [null],
      burnables: [barrel(1.4)],
      doorways: [doorway],
    });
    const areas = [
      { centre: { x: 0, y: 1.5, z: -9.5 }, size: { x: 40, y: 5, z: 21 } },
      { centre: { x: 0, y: 1.5, z: 10.5 }, size: { x: 40, y: 5, z: 19 } },
    ];
    const sim = createSim({ ...made, areas, world: new FakeWorld(made.boxes) });
    kindle(sim);
    run(sim, 1);

    const events = cleave(sim);

    expect(ofKind(events, 'cut')).toHaveLength(1);
    expect(scattered(events)).toHaveLength(1);
    expect(ofKind(events, 'cut')[0]?.tick).toBe(scattered(events)[0]?.tick);
    expect(taken(events)).toEqual([0]);
  });
});

describe('what warms beside a scattered thing', () => {
  it('goes on charring from the side of the fire that has burnt the longer', () => {
    const slow = { warms: 60, lasts: 60 };
    // The blow reaches the first alone, which is too far from the third to warm it.
    const sim = scene([{}, FAR], {
      torches: [null],
      burnables: [barrel(1.4, 0, 0, slow), barrel(2.7, 0, 0, slow), barrel(4, 0, 0, slow)],
    });
    kindle(sim, 2);
    run(sim, 30);
    kindle(sim, 0);
    run(sim, 30);
    expect(burnableOf(sim, 1)?.from).toEqual(burnableOf(sim, 2)?.flame);

    expect(scattered(cleave(sim))).toMatchObject([{ thing: 0 }]);

    expect(burnableOf(sim, 1)?.warmth).toBeGreaterThan(0);
    expect(burnableOf(sim, 1)?.from).toEqual(burnableOf(sim, 2)?.flame);
    // It burnt from the tick after it caught to the tick before the blow.
    const burnt = burnableOf(sim, 0);
    expect(burnt?.burned).toBeGreaterThan(30);
    expect(burnt?.burned).toBeLessThan(90);
  });
});

describe('the light of a scattered thing', () => {
  it('goes out, or goes on to another of the pile', () => {
    // Out of the striker's 2 m, so that no light goes with him.
    const alone = alight([], { burnables: [barrel(2.2)] });
    expect(alone.lights.filter(({ lit }) => lit)).toHaveLength(1);
    cleave(alone);
    expect(alone.lights.filter(({ lit }) => lit)).toHaveLength(0);

    // The second is out of the reach of the blow.
    const pile = alight([], { burnables: [barrel(2.2), barrel(3.4)] });
    const light = burnableOf(pile, 1)?.light ?? -1;
    expect(burnableOf(pile, 0)?.light).toBe(light);
    cleave(pile);
    expect(stageOf(pile, 1)).toBe('burning');
    expect(burnableOf(pile, 1)?.light).toBe(light);
    expect(pile.lights[light]?.lit).toBe(true);
  });

  it('goes with one whom it set alight, also on the tick on which the thing caught', () => {
    const sim = scene([{}, FAR], { torches: [null], burnables: [barrel(1.4)] });
    run(sim, SWING - 1, use(0, CLEAVE));
    ignite(sim as RunningSim, 0, -1);
    Object.assign((sim as RunningSim).burnables?.since ?? [], { 0: sim.tick + 1 });

    const events = run(sim, 1);

    expect(scattered(events)).toHaveLength(1);
    expect(sim.lights.find(({ burnsOn }) => burnsOn === 0)?.lit).toBe(true);
    expect((sim as RunningSim).flames?.used).toBe(true);
  });
});

describe('the order of the list', () => {
  /**
   * Two Warriors who face each other, each with a barrel at `z` before him, and one who stands within
   * 2 m of every flame. `order` is that of both lists.
   */
  function both(order: readonly number[], z: number) {
    const strikers: Placed[] = [
      { stats: WARRIOR, x: 0, z: 0 },
      { stats: WARRIOR, x: 2.8, z, facing: 180 },
    ];
    const things = (z === 0 ? [0] : [0, z]).map((each) => barrel(1.4, each));
    const listed = order.filter((each) => each < things.length);
    const sim = scene(
      [...order.map((each) => strikers[each] as Placed), friend(1.4, z === 0 ? -1 : z / 2), FAR],
      {
        torches: [],
        burnables: listed.map((each) => things[each] as (typeof things)[number]),
      },
    );
    for (let thing = 0; thing < listed.length; thing += 1) kindle(sim, thing);
    run(sim, 1);
    const events = run(sim, 40, use(0, CLEAVE), use(1, CLEAVE));
    const where = (id: number | null | undefined) => sim.characters[id ?? -1]?.position.x;
    return {
      sim,
      told: scattered(events).map(({ character, thing }) => ({
        by: where(character),
        at: burnableOf(sim, thing)?.flame.z,
      })),
      // The last to give him the effect is the one whose doing it is.
      friend: ofKind(events, 'afflicted')
        .filter(({ character, effect }) => character === 2 && effect === 'burning')
        .map(({ by }) => where(by))
        .at(-1),
    };
  }

  it('decides nothing of whose blow it was that two struck one thing with', () => {
    const one = both([0, 1], 0);

    expect(one.told).toEqual([{ by: 0, at: 0 }]);
    expect(one.friend).toBe(0);
    expect(both([1, 0], 0).told).toEqual(one.told);
    expect(both([1, 0], 0).friend).toBe(0);
  });

  it('decides nothing of whose doing it is that one burns by two things', () => {
    const one = both([0, 1], 3.5);
    const other = both([1, 0], 3.5);

    expect(one.told).toHaveLength(2);
    expect(other.told).toEqual(one.told);
    expect(one.friend).toBeDefined();
    expect(other.friend).toBe(one.friend);
  });

  it('plays the same again', () => {
    const first = both([0, 1], 3.5).sim;
    const again = both([0, 1], 3.5).sim;
    for (let tick = 0; tick < 120; tick += 1) {
      step(first);
      step(again);
    }

    expect(hashSim(again)).toBe(hashSim(first));
  });
});
