// Creatures that burn (docs/design/light.md#creatures-that-burn): who touches flames is alight at once,
// burns on for five seconds once he is out of them, and rolls it out with a dodge.
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  type Command,
  createRecorder,
  createSim,
  describeEffects,
  hashSim,
  replay,
  type Sim,
  step,
} from '../../src';
import { give } from '../../src/effects';
import type { RunningSim, SimRules } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { effect } from '../effects/fixtures';
import { between, RUNS } from '../fixtures';
import { hashByBytes } from '../reference/hash-by-bytes';
import {
  barrel,
  burns,
  BURNS,
  caught,
  CAUGHT,
  FAR,
  ignited,
  interact,
  pyre,
  scene,
  SCORCHING,
  setup,
  stageOf,
  taken,
} from './fire';
import {
  dodge,
  energy,
  GOBLIN,
  health,
  move,
  ofKind,
  type Placed,
  RULES,
  run,
  WARRIOR,
} from './fixtures';

/** One in a pyre at the origin, and one far off, without a torch. */
const inPyre = (who: Placed = {}, more: readonly Placed[] = [FAR]): Sim =>
  scene([who, ...more], { torches: [], burnables: [], lights: [pyre(0)] });

/** The ticks of a dodge of a Warrior in which flames do not catch him. */
const HARMLESS = WARRIOR.dodge.invulnerable * 60;

/** The rules of a run without those of fire: a pyre still gives its effect, and nothing is noted. */
const WITHOUT_FIRE: SimRules = { ...SCORCHING, combat: { ...RULES.combat } };

/** Puts a character somewhere at once, so that a test says on which tick he is out of the flames. */
function put(sim: Sim, character: number, x: number, z = 0): void {
  const { position } = (sim as RunningSim).characters[character] ?? expect.fail();
  position.x = x;
  position.z = z;
}

const sum = (all: readonly { readonly damage: number }[]) =>
  all.reduce((total, { damage }) => total + damage, 0);

describe('one who stands in flames', () => {
  it('is alight on the first tick in them, and is told so once', () => {
    const sim = inPyre();

    expect(caught(run(sim, 1))).toEqual([{ character: 0, tick: 1 }]);
    expect(caught(run(sim, 300))).toEqual([]);
  });

  it('is alight by the flames of a thing as by those of a light', () => {
    const sim = scene([{}, FAR], { burnables: [barrel(0.8)] });

    const events = run(sim, CAUGHT, interact(0));

    expect(caught(events)).toEqual([{ character: 0, tick: CAUGHT }]);
  });

  it('loses five health in each second, first a second after he caught', () => {
    const sim = inPyre();

    const events = run(sim, 301);

    expect(taken(events, 'burning')).toEqual(
      [61, 121, 181, 241, 301].map((tick) => ({ damage: 5, tick })),
    );
    expect(health(sim)).toBe(WARRIOR.health - 25);
  });

  it('keeps that beat as he goes from one fire into another', () => {
    const sim = scene([{}, FAR], { torches: [], burnables: [], lights: [pyre(0), pyre(1.5)] });
    run(sim, 20);
    put(sim, 0, 1.5);

    const events = run(sim, 101);

    expect(taken(events, 'burning').map(({ tick }) => tick)).toEqual([61, 121]);
    expect(caught(events)).toEqual([]);
  });

  it('loses no more in two fires at once than in one', () => {
    const sim = scene([{}, FAR], { torches: [], burnables: [], lights: [pyre(0.4), pyre(-0.4)] });

    const events = run(sim, 301);

    expect(caught(events)).toEqual([{ character: 0, tick: 1 }]);
    expect(sum(taken(events, 'burning'))).toBe(25);
  });
});

describe('one who burns', () => {
  /** A Warrior who has just caught fire, out of the flames from the next tick on. */
  function alight(who: Placed = {}, more: readonly Placed[] = [FAR]): Sim {
    const sim = inPyre(who, more);
    run(sim, 1);
    put(sim, 0, 5);
    return sim;
  }

  it('burns for five seconds once he is out, and loses five health in each', () => {
    const sim = alight();
    const left = sim.tick;

    const events = run(sim, BURNS + 60);

    expect(taken(events, 'burning')).toEqual(
      [60, 120, 180, 240, 300].map((after) => ({ damage: 5, tick: left + after })),
    );
    expect(ofKind(events, 'relieved').map(({ effect: id, tick }) => [id, tick])).toEqual([
      ['burning', left + BURNS],
    ]);
    expect(burns(sim)).toBe(false);
  });

  it('burns as long from the last tick in the flames, however long he stood there', () => {
    const sim = inPyre({ stats: { ...WARRIOR, health: 1000 } });
    run(sim, 1 + 480);
    put(sim, 0, 5);
    const left = sim.tick;

    expect(sum(taken(run(sim, BURNS - 1), 'burning'))).toBe(20);
    expect(burns(sim)).toBe(true);
    const events = run(sim, 1);

    expect(sim.tick).toBe(left + BURNS);
    expect(sum(taken(events, 'burning'))).toBe(5);
    expect(burns(sim)).toBe(false);
  });

  it('begins his five seconds anew when he goes back into them', () => {
    const sim = alight();
    run(sim, 200);
    put(sim, 0, 0);
    run(sim, 1);
    put(sim, 0, 5);

    run(sim, BURNS - 1);
    expect(burns(sim)).toBe(true);
    run(sim, 1);
    expect(burns(sim)).toBe(false);
  });

  it('is told of once, by nobody, and dies of it by nobody', () => {
    const sim = alight({ stats: { ...WARRIOR, health: 14 } });

    const events = run(sim, BURNS);

    expect(ofKind(events, 'died')).toMatchObject([{ character: 0, by: null }]);
    expect((sim as RunningSim).combat[0]?.felledBy).toBeNull();
    expect(burns(sim)).toBe(false);
    expect(sum(taken(events, 'burning'))).toBeGreaterThan(0);
    expect(caught(events)).toEqual([]);
  });

  it('whom another set alight is killed by that one, but by nobody once he has stood in flames', () => {
    for (const [inFlames, by] of [
      [false, 1],
      [true, null],
    ] as const) {
      const sim = inPyre({ x: 5, stats: { ...WARRIOR, health: 14 } }) as RunningSim;
      give(sim, SCORCHING, sim.characters[0] ?? expect.fail(), 'burning', 1);
      if (inFlames) put(sim, 0, 0);
      run(sim, 1);
      put(sim, 0, 5);

      const events = run(sim, BURNS);

      expect(ofKind(events, 'died')).toMatchObject([{ character: 0, by }]);
    }
  });

  it('sets nothing and nobody alight as he goes by', () => {
    const near: Placed = { stats: GOBLIN, x: 5.9, facing: 180 };
    const sim = scene([{}, near, FAR], {
      torches: [],
      lights: [pyre(0)],
      burnables: [barrel(5, 0.9)],
    });
    run(sim, 1);
    put(sim, 0, 5);

    const events = run(sim, BURNS + 60);

    expect(taken(events, 'burning')).toHaveLength(5);
    expect(health(sim, 1)).toBe(GOBLIN.health);
    expect(ignited(events)).toEqual([]);
    expect(stageOf(sim)).toBe('whole');
    expect((sim as RunningSim).burnables?.warmth).toEqual([0]);
  });

  it('loses no more once the fight is over, and his burning still ends', () => {
    const sim = scene([{}, { stats: { ...GOBLIN, health: 1 }, x: 3 }], {
      torches: [],
      burnables: [],
      lights: [pyre(0), pyre(3)],
    });
    // The goblin dies on the first harm, on the same tick as the Warrior's first.
    run(sim, 61);
    expect(sim.characters[1]?.dead).toBe(true);
    put(sim, 0, 6);
    const left = health(sim);

    run(sim, BURNS);

    expect(health(sim)).toBe(left);
    expect(burns(sim)).toBe(false);
  });
});

describe('a dodge', () => {
  /** A pyre so wide that a dodge does not leave it. */
  const wide = (): Sim => {
    const one = pyre(0);
    return scene([{}, FAR], {
      torches: [],
      burnables: [],
      lights: [
        {
          ...one,
          source: { ...one.source, burns: { radius: 9, edge: 0.45, effect: 'burning' } },
        },
      ],
    });
  };

  it('rolls the burning out on the tick on which it starts, for its usual energy', () => {
    const sim = inPyre();
    run(sim, 1);
    put(sim, 0, 5);
    run(sim, 10);
    const before = energy(sim);

    const events = run(sim, 1, dodge(0));

    expect(ofKind(events, 'dodged')).toHaveLength(1);
    expect(ofKind(events, 'relieved').map(({ effect: id }) => id)).toEqual(['burning']);
    expect(before - energy(sim)).toBe(WARRIOR.dodge.energy);
    expect(describeEffects(sim, 0)).toEqual([]);
    expect(taken(run(sim, BURNS), 'burning')).toEqual([]);
  });

  it('carries him out of the flames unburnt', () => {
    const sim = inPyre();
    run(sim, 1);

    run(sim, 1, dodge(0));
    const events = run(sim, 60);

    expect(caught(events)).toEqual([]);
    expect(burns(sim)).toBe(false);
    expect(health(sim)).toBe(WARRIOR.health);
  });

  it('rolls nothing out that he cannot pay for, or that keeps him from it', () => {
    const steady = {
      ...SCORCHING,
      effects: { ...SCORCHING.effects, steady: effect('steady', { canDodge: false }) },
    };
    const tired = inPyre();
    ((tired as RunningSim).combat[0] ?? expect.fail()).energy = 0;
    const held = scene([{}, FAR], {
      torches: [],
      burnables: [],
      lights: [pyre(0)],
      rules: steady,
    });
    give(
      held as RunningSim,
      steady,
      (held as RunningSim).characters[0] ?? expect.fail(),
      'steady',
      0,
    );
    for (const sim of [tired, held]) {
      run(sim, 1);
      ((sim as RunningSim).combat[0] ?? expect.fail()).energy = sim === tired ? 0 : 100;

      const events = run(sim, 1, dodge(0));

      expect(ofKind(events, 'refused')).toHaveLength(1);
      expect(burns(sim)).toBe(true);
    }
  });

  it('that ends in the flames leaves him alight on the tick after its harmless ticks', () => {
    const sim = wide();
    run(sim, 1);
    const rolled = sim.tick + 1;

    const events = run(sim, 60, dodge(0));

    expect(ofKind(events, 'relieved').map(({ tick }) => tick)).toEqual([rolled]);
    expect(caught(events)).toEqual([{ character: 0, tick: rolled + HARMLESS }]);
  });
});

describe('the run of one who burns', () => {
  it('hashes as before until somebody stands in the flames', () => {
    const sim = scene([{ x: 3 }, FAR], { torches: [], burnables: [], lights: [pyre(0)] });
    const before = scene([{ x: 3 }, FAR], {
      torches: [],
      burnables: [],
      lights: [pyre(0)],
      rules: WITHOUT_FIRE,
    });
    for (const each of [sim, before]) run(each, 60);
    expect(hashSim(sim)).toBe(hashSim(before));
    expect(hashSim(sim)).toBe(hashByBytes(sim));

    for (const each of [sim, before]) {
      put(each, 0, 0);
      run(each, 1);
    }
    expect(hashSim(sim)).not.toBe(hashSim(before));
    expect(hashSim(sim)).toBe(hashByBytes(sim));
  });

  it('has who stands in flames, and since when, in its hash', () => {
    const sim = inPyre() as RunningSim;
    run(sim, 10);
    const flames = sim.flames ?? expect.fail();
    const whole = hashSim(sim);

    for (const numbers of [flames.since, flames.last, flames.felt, flames.first, flames.reach]) {
      const was = numbers[0] ?? expect.fail();
      numbers[0] = was + 1;
      expect(hashSim(sim)).not.toBe(whole);
      numbers[0] = was;
    }
    expect(hashSim(sim)).toBe(whole);
    const at = flames.at[0] ?? expect.fail();
    for (const place of [at, flames.from[0] ?? expect.fail()]) {
      place.x += 1;
      expect(hashSim(sim)).not.toBe(whole);
      expect(hashSim(sim)).toBe(hashByBytes(sim));
      place.x -= 1;
    }
  });

  it('keeps the nearest flame that he stood in, whichever is listed first, and past a dodge', () => {
    // Two pyres that both reach him, the nearer of them ahead; then two as near as each other.
    for (const [places, nearest] of [
      [[-0.6, 0.4], 0.4],
      [[-0.5, 0.5], -0.5],
    ] as const) {
      for (const listed of [places, [...places].reverse()]) {
        const sim = scene([{}, FAR], {
          torches: [],
          burnables: [],
          lights: listed.map((x) => pyre(x)),
        }) as RunningSim;
        run(sim, 31);
        const flames = sim.flames ?? expect.fail();

        expect(flames.from[0]).toMatchObject({ x: nearest, z: 0 });
        expect(flames.felt[0]).toBe(sim.tick);

        const felt = flames.felt[0] ?? 0;
        put(sim, 0, 8);
        run(sim, 1, dodge(0));

        expect(burns(sim)).toBe(false);
        expect(flames.last[0]).toBe(-1);
        expect(flames.felt[0]).toBe(felt);
      }
    }
  });

  it('comes out the same replayed, and taken up as one burns', () => {
    const made = setup([{}, { stats: GOBLIN, x: 15, z: 15 }], {
      torches: [],
      burnables: [],
      lights: [pyre(0)],
    });
    const sim = createSim({ ...made, world: new FakeWorld(made.boxes) });
    const recorder = createRecorder('test', made);
    const tick = (given: Command[] = []) => {
      step(sim, given);
      recorder.note(sim, given);
    };
    while (sim.tick < 30) tick();
    tick([move(0, 1, 0)]);
    while (sim.tick < 120) tick();
    expect(burns(sim)).toBe(true);
    const halfway = recorder.file(sim);
    while (sim.tick < 400) tick();
    const file = recorder.file(sim);

    expect(burns(sim)).toBe(false);
    expect(replay(file, new FakeWorld(made.boxes)).differsAt).toBeNull();
    const resumed = replay(halfway, new FakeWorld(made.boxes));
    expect(resumed.differsAt).toBeNull();
    expect(burns(resumed.sim)).toBe(true);
    while (resumed.sim.tick < sim.tick) step(resumed.sim);
    expect(hashSim(resumed.sim)).toBe(hashSim(sim));
  });

  it('draws no chance', () => {
    const burnt = inPyre() as RunningSim;
    const spared = inPyre({ x: 4 }) as RunningSim;
    run(burnt, 200);
    run(spared, 200);

    expect(burnt.chance.state()).toBe(spared.chance.state());
  });

  it('never burns one who is not told of it, nor for longer than five seconds out of a fire', async () => {
    const walk = fc.array(
      fc.tuple(
        fc.oneof(
          {
            weight: 4,
            arbitrary: fc.tuple(between(-1, 1), between(-1, 1)).map(([x, z]) => move(0, x, z)),
          },
          { weight: 1, arbitrary: fc.constant(dodge(0)) },
        ),
        fc.integer({ min: 1, max: 60 }),
      ),
      { maxLength: 12 },
    );
    await fc.assert(
      fc.property(walk, (script) => {
        const sim = scene([{ stats: { ...WARRIOR, health: 1000 } }, FAR], {
          torches: [],
          burnables: [],
          lights: [pyre(0), pyre(2.4, 1)],
        });
        /** The first tick on which flames catch him after a dodge, and the last on which they did. */
        let catchable = 0;
        let last = -Infinity;
        let burning = false;
        const check = (): void => {
          const { x, z } = sim.characters[0]?.position ?? expect.fail();
          const inside = [
            [0, 0],
            [2.4, 1],
          ].some(([a = 0, b = 0]) => (x - a) ** 2 + (z - b) ** 2 <= 0.81);
          if (sim.events.some(({ kind }) => kind === 'dodged')) {
            burning = false;
            catchable = sim.tick + HARMLESS;
          }
          if (inside && sim.tick >= catchable) {
            burning = true;
            last = sim.tick;
          }
          if (sim.tick - last >= BURNS) burning = false;
          if (burns(sim) !== burning) expect(burns(sim)).toBe(burning);
        };
        for (const [given, ticks] of [...script, [move(0, 1, 0), 600] as const]) {
          step(sim, [given]);
          check();
          for (let tick = 1; tick < ticks; tick += 1) {
            step(sim);
            check();
          }
        }
        expect(burns(sim)).toBe(false);
      }),
      { ...RUNS, numRuns: 60 },
    );
  });
});

describe('how near a flame a body burns', () => {
  it.each([
    // [its radius, how far from the flame its middle is still in the fire]
    [0.3, 0.9],
    [0.4, 0.9],
    [0.45, 0.9],
    [0.55, 1],
    [0.7, 1.15],
  ])('at a radius of %s m: %s m', (radius, reach) => {
    for (const [x, burnt] of [
      [reach - 0.001, true],
      [reach, true],
      [reach + 0.001, false],
    ] as const) {
      const sim = scene([{ stats: { ...GOBLIN, radius }, x }, FAR], {
        torches: [],
        burnables: [],
        lights: [pyre(0)],
      });
      const events = run(sim, 1);

      expect(caught(events).length > 0, `at ${String(x)} m`).toBe(burnt);
    }
  });

  it('goes by the radius of the fire alone in height, however broad he is', () => {
    // The flame is 1.7 m up: 0.95 m over the head of one 0.75 m tall.
    const low = { ...GOBLIN, radius: 0.55, height: 0.75 };
    const sim = scene([{ stats: low, x: 0.5 }, FAR], {
      torches: [],
      burnables: [],
      lights: [pyre(0)],
    });

    expect(caught(run(sim, 1))).toEqual([]);
  });
});
