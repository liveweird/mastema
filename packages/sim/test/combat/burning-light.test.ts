// The light of one who burns (docs/design/light.md#creatures-that-burn): one of the spare lights goes
// with him, unless he is by a fire that gives light already, and goes out with his burning.
import type { RoomDoorway } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  awareness,
  burnableOf,
  describeSenses,
  doorOf,
  effectsOf,
  handOf,
  hashSim,
  holdsFlame,
  type LightPlacement,
  type Sim,
  step,
} from '../../src';
import type { RunningSim } from '../../src/sim';
import { RUNS } from '../fixtures';
import { hashByBytes } from '../reference/hash-by-bytes';
import {
  barrel,
  BODY_FIRE,
  burns,
  BURNS,
  CATCHES,
  CAUGHT,
  FAR,
  interact,
  lightOn,
  type Options,
  pyre,
  scene,
  spares,
  stageOf,
} from './fire';
import { dodge, GOBLIN, health, move, type Placed, run, WARRIOR } from './fixtures';

const running = (sim: Sim) => sim as RunningSim;

function put(sim: Sim, character: number, x: number, z = 0): void {
  const { position } = running(sim).characters[character] ?? expect.fail();
  position.x = x;
  position.z = z;
}

/** So tough that no fire of a test kills him. */
const TOUGH = { ...WARRIOR, health: 1000 };

/** As many as there are places, each of whom has just caught fire and stands at his own. */
function alight(places: readonly (readonly [x: number, z: number])[], options: Options = {}): Sim {
  const sim = scene([...places.map(([, z]): Placed => ({ stats: TOUGH, x: -15, z })), FAR], {
    torches: [],
    burnables: [],
    ...options,
    lights: [...places.map(([, z]) => pyre(-15, z)), ...(options.lights ?? [])],
  });
  run(sim, 1 + CATCHES);
  places.forEach(([x, z], id) => {
    put(sim, id, x, z);
  });
  return sim;
}

/** Whom the spare lights burn on, by spare. */
const bearers = (sim: Sim) => {
  const { spares: places } = running(sim).flames ?? expect.fail();
  return places.map((place) => sim.lights[place]?.burnsOn);
};

describe('the light of one who burns', () => {
  it('goes with him as a torch in his hand would, and nobody holds it', () => {
    const sim = alight([[0, 0]]);
    run(sim, 1, move(0, 0, 1));

    const light = lightOn(sim) ?? expect.fail();
    expect(light).toMatchObject({ lit: true, carriedBy: null, lastCarrier: null, burnsOn: 0 });
    expect(light.source).toEqual(BODY_FIRE);
    expect(light.brightness).toBeCloseTo(BODY_FIRE.brightness);
    for (let tick = 0; tick < 60; tick += 1) {
      const { position, facing } = sim.characters[0] ?? expect.fail();
      const { forward, left, height } = WARRIOR.carry;
      expect(light.position.x).toBeCloseTo(position.x + forward * facing.x + left * facing.z);
      expect(light.position.y).toBeCloseTo(position.y + height);
      expect(light.position.z).toBeCloseTo(position.z + forward * facing.z - left * facing.x);
      step(sim);
    }
    expect(sim.characters[0]?.position.z).toBeGreaterThan(1);
    expect(holdsFlame(sim, 0)).toBe(false);
  });

  it('goes out on the tick on which his burning ends, and is free', () => {
    const over: readonly [string, (sim: Sim) => void][] = [
      ['time', (sim) => run(sim, BURNS - 1)],
      ['a dodge', (sim) => run(sim, 1, dodge(0))],
      [
        'death',
        (sim) => {
          (running(sim).combat[0] ?? expect.fail()).health = 0;
          step(sim);
        },
      ],
    ];
    for (const [why, end] of over) {
      const sim = alight([[0, 0]]);
      step(sim);
      const light = lightOn(sim) ?? expect.fail(why);
      end(sim);

      expect(burns(sim), why).toBe(false);
      expect(light, why).toMatchObject({ lit: false, brightness: 0, burnsOn: null });
      expect(spares(sim, 1).some(({ lit }) => lit)).toBe(false);
      expect(running(sim).flames, why).toMatchObject({ host: [-1, -1, -1], swell: [1, 1, 1] });
    }
  });

  it('is none while he is by a pyre, and one as soon as he is 2.5 m from it', () => {
    const sim = alight([[-13, 0]]);
    step(sim);
    expect(burns(sim)).toBe(true);
    expect(bearers(sim)).toEqual([null, null, null]);

    // His own flame is 0.35 m ahead of him.
    put(sim, 0, -12);
    step(sim);

    expect(bearers(sim)).toEqual([0, null, null]);
    // And he keeps it when he comes near again.
    put(sim, 0, -13);
    step(sim);
    expect(bearers(sim)).toEqual([0, null, null]);
  });

  it('is that of a thing that burns near him, which grows by him while he is there', () => {
    const sim = scene([{ stats: TOUGH }, FAR], { burnables: [barrel(0.8, 0, 0, { lasts: 30 })] });
    run(sim, CAUGHT + CATCHES + 90, interact(0));
    const lent = sim.lights[1] ?? expect.fail();
    expect(burns(sim)).toBe(true);
    expect(bearers(sim)).toEqual([null, null, null]);
    expect(lent.source.brightness).toBeCloseTo(0.8 * 1.35);

    put(sim, 0, -3);
    run(sim, 90);

    expect(bearers(sim)).toEqual([null, 0, null]);
    expect(lent.source.brightness).toBeCloseTo(0.8);
  });

  it('is shared by one who burns beside him, who gets his own once he is further off', () => {
    for (const order of [
      [0, 2],
      [2, 0],
    ]) {
      const sim = alight(order.map((z) => [0, z] as const));
      step(sim);
      const first = order.indexOf(0);
      expect(bearers(sim)).toEqual([first, null, null]);
      run(sim, 60);
      expect(lightOn(sim, first)?.source.brightness).toBeCloseTo(0.7 * 1.35);

      put(sim, 1 - first, 0, 3);
      step(sim);

      expect(bearers(sim)).toEqual([first, 1 - first, null]);
    }
  });

  it('is left out where none is free, until one is', () => {
    const at = [0, 3, 6, 9].map((z) => [0, z] as const);
    const sim = alight(at);
    step(sim);
    expect(bearers(sim)).toEqual([0, 1, 2]);
    expect(burns(sim, 3)).toBe(true);

    run(sim, 1, dodge(1));

    expect(bearers(sim)).toEqual([0, 3, 2]);
  });

  it('goes to a thing that catches and finds none free, and he only glows', () => {
    // Three who burn far from each other and one with a torch at a barrel.
    const places = [0, 4, 8].map((z): Placed => ({ stats: TOUGH, x: -15, z }));
    const sim = scene([{}, ...places, FAR], {
      lights: [0, 4, 8].map((z) => pyre(-15, z)),
      burnables: [barrel(1)],
    });
    run(sim, 1 + CATCHES, interact(0));
    places.forEach(({ z = 0 }, place) => {
      put(sim, 1 + place, -8, z);
    });
    run(sim, CAUGHT - sim.tick - 1);
    expect(bearers(sim)).toEqual([1, 2, 3]);

    step(sim);

    expect(stageOf(sim)).toBe('burning');
    expect(bearers(sim)).toEqual([1, 2, null]);
    expect(burnableOf(sim, 0)?.light).toBe(6);
    expect(sim.lights[6]).toMatchObject({ lit: true, position: { x: 1, y: 1.6, z: 0 } });
    expect(sim.lights[6]?.source.id).toBe('barrel-fire');
    expect(burns(sim, 3)).toBe(true);
    // Another has rolled his out, so he has one again.
    run(sim, 1, dodge(1));
    expect(bearers(sim)).toEqual([3, 2, null]);
  });

  it('is no work for a hand', () => {
    const sim = alight([
      [0, 0],
      [0, 1],
    ]);
    step(sim);
    expect(lightOn(sim)).toBeDefined();
    expect([0, 1].map((id) => handOf(sim, id).work)).toEqual(['none', 'none']);
  });

  it('holds no door, nor does it where it went out', () => {
    const doorway: RoomDoorway = {
      centre: { x: 1, y: 1.5, z: 0 },
      size: { x: 0.2, y: 3, z: 2 },
      between: [0, 1],
      door: 'open',
    };
    const sim = alight([[0.8, 0]], { doorways: [doorway] });
    step(sim);
    const light = lightOn(sim) ?? expect.fail();
    // It burns, and is rolled out, right in the way of the leaf.
    expect(Math.abs(light.position.x - 1)).toBeLessThan(0.1);
    run(sim, 60, dodge(0));
    expect(light).toMatchObject({ lit: false, burnsOn: null });
    Object.assign(light.position, { x: 1, y: 1, z: 0 });
    put(sim, 0, 0);

    expect(handOf(sim, 0).work).toBe('shut');
    run(sim, 60, interact(0));

    expect(doorOf(sim, 0)?.shut).toBe(true);
  });
});

describe('what others see of one who burns', () => {
  /** A goblin that looks at one who burns from so far off, without another light near. */
  function watched(far: number, crowd = 0): Sim {
    const others = Array.from({ length: crowd }, (_, place) => [0, -9 + place * 3] as const);
    const sim = alight([[0, 0], ...others]);
    const watcher = sim.characters.length - 1;
    const { facing } = running(sim).characters[watcher] ?? expect.fail();
    put(sim, watcher, far);
    facing.x = -1;
    facing.z = 0;
    return sim;
  }
  const { dark, lit } = GOBLIN.sight;

  it('is all that they see of one in full light, with a light of his own or without', () => {
    for (const crowd of [0, 3]) {
      const sim = watched(lit - 0.1, crowd);
      step(sim);
      // Those listed after him stand before him by their places, and take all three.
      expect(lightOn(sim) !== undefined).toBe(crowd === 0);
      expect(awareness(sim, sim.characters.length - 1, 0).seen).toBe(true);
    }
    const beyond = watched(lit + 0.1);
    step(beyond);
    expect(awareness(beyond, 1, 0).seen).toBe(false);
  });

  it('ends with the burning', () => {
    const sim = watched((lit + dark) / 2);
    step(sim);
    expect(awareness(sim, 1, 0).seen).toBe(true);

    // It rolls away from the one who looks and out of the flames.
    run(sim, 30, dodge(0));

    expect(awareness(sim, 1, 0).seen).toBe(false);
  });

  it('is a light that they did not expect, and none that his own side minds', () => {
    // A wall of darkness: he burns out of the cone of nobody.
    const sim = scene(
      [
        { stats: TOUGH, x: -15 },
        { x: 3, facing: 180 },
        { ...FAR, x: 6, z: 0 },
      ],
      {
        torches: [],
        burnables: [],
        lights: [pyre(-15)],
      },
    );
    run(sim, 1 + CATCHES);
    put(sim, 0, 0);
    run(sim, 5);
    const noted = (observer: number) => describeSenses(sim, observer).lights[1];

    expect(noted(1)).toMatchObject({ tick: 0, expected: true });
    expect(noted(2)?.tick).toBeGreaterThan(CATCHES);
    const { tick } = noted(2) ?? expect.fail();
    // As he goes on with it, it is news again, as a torch in a hand is.
    put(sim, 0, 0, 1.5);
    step(sim);
    expect(noted(2)?.tick).toBeGreaterThan(tick);
  });
});

describe('any who burn', () => {
  const spots = fc.uniqueArray(
    fc.tuple(fc.integer({ min: -4, max: 4 }), fc.integer({ min: -4, max: 4 })),
    { minLength: 2, maxLength: 6, selector: ([x, z]) => `${String(x)} ${String(z)}` },
  );
  const fires = fc.uniqueArray(
    fc.tuple(fc.integer({ min: -4, max: 4 }), fc.integer({ min: -4, max: 4 })),
    { minLength: 1, maxLength: 4, selector: ([x, z]) => `${String(x)} ${String(z)}` },
  );
  /**
   * By the place in the first list: one of them stands somewhere else from then on, or dodges where it
   * is, and for how many ticks that is. None walks, for who gives way to whom goes by the list.
   */
  const script = fc.array(
    fc.tuple(
      fc.nat(5),
      fc.option(fc.tuple(fc.integer({ min: -4, max: 4 }), fc.integer({ min: -4, max: 4 }))),
      fc.integer({ min: 1, max: 60 }),
    ),
    { maxLength: 10 },
  );
  const STILL = { ...TOUGH, dodge: { ...WARRIOR.dodge, distance: 0 } };
  const placesOf = (who: readonly (readonly [number, number])[]) =>
    who.map(([x, z]): Placed => ({ stats: STILL, x: x * 1.1, z: z * 1.1 }));

  /** Carries out one line of the script for whoever has this id. */
  function act(sim: Sim, id: number, to: readonly [number, number] | null): void {
    if (!to) {
      step(sim, [dodge(id)]);
      return;
    }
    const [x, z] = [to[0] * 1.1, to[1] * 1.1];
    const taken = sim.characters.some(
      ({ id: other, position }) => other !== id && Math.hypot(position.x - x, position.z - z) < 1,
    );
    if (!taken) put(sim, id, x, z);
    step(sim);
  }

  it('go the same whichever way round they, the things and the lights are listed', async () => {
    await fc.assert(
      fc.property(spots, fires, fires, script, (who, things, lights, commands) => {
        const count = who.length;
        const made = (flipped: boolean): Sim => {
          const turn = <T>(list: readonly T[]) => (flipped ? list.toReversed() : list);
          return scene(turn(placesOf(who)), {
            torches: [],
            burnables: turn(things).map(([x, z]) => barrel(x + 0.5, z + 0.3)),
            lights: turn(lights).map(([x, z]): LightPlacement => pyre(x - 0.4, z - 0.6)),
            // The bodies may stand where a thing does.
            solid: false,
          });
        };
        const forth = made(false);
        const back = made(true);
        const idIn = (sim: Sim, id: number): number => (sim === back ? count - 1 - id : id);
        const seen = (sim: Sim) => ({
          characters: who.map((_, id) => {
            const { position } = sim.characters[idIn(sim, id)] ?? expect.fail();
            return [
              { ...position },
              health(sim, idIn(sim, id)),
              effectsOf(sim, idIn(sim, id)),
              lightOn(sim, idIn(sim, id))?.brightness,
            ];
          }),
          lights: spares(sim, lights.length).map(({ position, brightness, burnsOn }) => [
            { ...position },
            brightness,
            burnsOn === null ? null : idIn(sim, burnsOn),
          ]),
          things: things.map((_, place) => {
            const { stage, light, since } =
              burnableOf(sim, sim === back ? things.length - 1 - place : place) ?? expect.fail();
            return [stage, light, since];
          }),
        });
        for (const [whom, to, ticks] of [...commands, [0, null, 200] as const]) {
          for (const sim of [forth, back]) {
            act(sim, idIn(sim, whom % count), to);
            for (let tick = 1; tick < ticks; tick += 1) step(sim);
          }
          expect(seen(back)).toEqual(seen(forth));
        }
        expect(hashSim(forth)).toBe(hashByBytes(forth));
      }),
      { ...RUNS, numRuns: 60 },
    );
  });

  it('never leave a light behind that burns on nobody and by nothing', async () => {
    await fc.assert(
      fc.property(spots, fires, script, (who, lights, commands) => {
        const sim = scene(placesOf(who), {
          torches: [],
          burnables: [],
          lights: lights.map(([x, z]) => pyre(x, z)),
        });
        const check = (): void => {
          for (const light of spares(sim, lights.length)) {
            const on = light.burnsOn;
            if (light.lit !== (on !== null) || (on !== null && !burns(sim, on))) {
              expect.fail(`A light burns on ${String(on)} at tick ${String(sim.tick)}`);
            }
          }
          const all = bearers(sim).filter((on) => on !== null);
          if (new Set(all).size !== all.length) expect.fail('One has two lights');
        };
        for (const [whom, to, ticks] of commands) {
          act(sim, whom % who.length, to);
          check();
          for (let tick = 1; tick < ticks; tick += 1) {
            step(sim);
            check();
          }
        }
      }),
      { ...RUNS, numRuns: 60 },
    );
  });
});
