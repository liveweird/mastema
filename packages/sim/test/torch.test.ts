// Light as a tool: the torch that is dropped, thrown and picked up, lights that are put out and lit,
// the hand that a torch takes from the shield, and the fire (decisions 34 to 38 of
// docs/milestones/m3.md).
import type { LightSource } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  actionOf,
  type Command,
  createSim,
  describeCombat,
  describeEffects,
  describeSenses,
  handOf,
  hashSim,
  type IWorldQuery,
  type LightPlacement,
  lightLevelAt,
  refusalOf,
  type Sim,
  type SimEvent,
  step,
} from '../src';
import type { RunningLight, RunningSim } from '../src/sim';
import { FakeWorld } from '../src/testing/fake-world';
import { CLEAVE, GOBLIN, placed, type Placed, WARRIOR } from './combat/fixtures';
import { effect, EFFECTS } from './effects/fixtures';
import { between, open, points, RULES, RUNS, source } from './fixtures';

const RULES_WITH_FIRE = {
  ...RULES,
  effects: {
    ...EFFECTS,
    burning: effect('burning', { harm: { health: 5, every: 1 }, lasts: 5 }),
  },
};
const BASH = { ...CLEAVE, id: 'bash', needsHand: true };
const HAMMER = { ...CLEAVE, id: 'hammer', stagger: 0.6, windup: 0.2, energy: 0 };
const PYRE = source({
  id: 'pyre',
  putOut: null,
  kindle: null,
  burns: { radius: 0.9, edge: 0.45, effect: 'burning' },
});
/** One that goes by its ears alone: a flame in the air would tell it as much. */
const EARS = { ...GOBLIN, sight: { ...GOBLIN.sight, flame: 0 } };
const BRAZIER = source({ putOut: { seconds: 2, noise: 8 }, kindle: { seconds: 1.5, noise: 4 } });

const torch = (carriedBy = 0, rest: Partial<LightPlacement> = {}): LightPlacement => ({
  source: source(),
  position: { x: 0, y: 0, z: 0 },
  carriedBy,
  ...rest,
});
const lamp = (
  x: number,
  z: number,
  rest: Partial<LightPlacement> = {},
  of: LightSource = source(),
) => ({
  source: of,
  position: { x, y: 1.5, z },
  ...rest,
});

function scene(
  lights: readonly LightPlacement[],
  characters: readonly Placed[] = [{}],
  world: IWorldQuery = open,
): Sim {
  return createSim({
    seed: 1,
    world,
    lights,
    rules: RULES_WITH_FIRE,
    characters: characters.map((one) => placed({ skills: [CLEAVE, BASH], ...one })),
  });
}

/** Steps for so many ticks, with commands on the first. Returns what happened. */
function run(sim: Sim, ticks: number, ...commands: Command[]): (SimEvent & { tick: number })[] {
  const events: (SimEvent & { tick: number })[] = [];
  for (let tick = 0; tick < ticks; tick += 1) {
    step(sim, tick === 0 ? commands : []);
    for (const event of sim.events) events.push({ ...event, tick: sim.tick });
  }
  return events;
}

const of = (kind: SimEvent['kind'], events: readonly SimEvent[]) =>
  events.filter((event) => event.kind === kind);
const does = (kind: 'drop' | 'throw' | 'interact' | 'dodge', character = 0): Command => ({
  kind,
  character,
});
const aim = (x: number, z: number, character = 0): Command => ({ kind: 'aim', character, x, z });
const guard = (up: boolean): Command => ({ kind: 'guard', character: 0, up });
const lightIn = (sim: Sim, place = 0): RunningLight => {
  const light = (sim as RunningSim).lights[place];
  if (!light) throw new Error('There is no such light');
  return light;
};

describe('a torch that is dropped', () => {
  it('falls at once, whatever its carrier is at, and burns on at 0.3 m', () => {
    const sim = scene([torch()]);
    run(sim, 5, { kind: 'use', character: 0, skill: 'cleave' });

    const events = run(sim, 1, does('drop'));

    expect(of('dropped', events)).toMatchObject([{ character: 0, light: 0 }]);
    expect(actionOf(sim, 0).kind).toBe('attack');
    expect(lightIn(sim)).toMatchObject({ carriedBy: null, lastCarrier: 0, lit: true });
    expect(lightIn(sim).position).toEqual({ x: 0.25, y: 0.3, z: -0.25 });
    const lies = { ...lightIn(sim).position };
    run(sim, 30, { kind: 'move', character: 0, x: 1, z: 0, pace: 'run' });
    expect(lightIn(sim).position).toEqual(lies);
    expect(lightLevelAt(sim, { x: 1, y: 0.1, z: 0 })).toBeGreaterThan(0.9);
  });

  it('is told off when there is none', () => {
    const sim = scene([]);
    expect(of('refused', run(sim, 2, does('drop')))).toMatchObject([
      { skill: 'drop', reason: 'nothing' },
    ]);
    expect(of('refused', run(sim, 2, does('throw')))).toMatchObject([
      { skill: 'throw', reason: 'nothing' },
    ]);
  });

  it.each([
    ['of 0.6 s', HAMMER, true],
    ['of 0.25 s', { ...HAMMER, stagger: 0.25 }, false],
  ])('is let go by a stagger %s: %s', (_what, skill, falls) => {
    const sim = scene([torch()], [{}, { x: 1.2, facing: 180, stats: GOBLIN, skills: [skill] }]);

    const events = run(sim, 40, { kind: 'use', character: 1, skill: 'hammer' });

    expect(of('staggered', events)).toHaveLength(1);
    expect(of('dropped', events)).toHaveLength(falls ? 1 : 0);
    expect(lightIn(sim).carriedBy).toBe(falls ? null : 0);
  });

  it('can be picked up again by its own side, and is in the hand after 0.6 s', () => {
    const sim = scene([torch()]);
    run(sim, 1, does('drop'));

    expect(handOf(sim, 0)).toEqual({ work: 'torch', thing: 0 });
    const events = run(sim, 37, does('interact'));

    expect(of('took', events)).toMatchObject([{ character: 0, item: 'torch', tick: 38 }]);
    expect(lightIn(sim)).toMatchObject({ carriedBy: 0, lastCarrier: 0 });
    expect(lightIn(sim).position.y).toBe(1.5);
  });

  it('is not picked up by one who has another in his hand', () => {
    const sim = scene([torch(1), torch(0)], [{}, { x: 0.6, z: 0.8 }]);
    run(sim, 1, does('drop', 1));

    expect(lightIn(sim).carriedBy).toBeNull();
    expect(handOf(sim, 0).work).toBe('none');
  });

  it('is out of reach once another has carried it off', () => {
    const sim = scene([torch()], [{}, { x: 1, facing: 180, stats: GOBLIN }]);
    run(sim, 1, does('drop'));
    run(sim, 20, does('interact', 1));
    // As if it had been picked up and let fall again meanwhile.
    Object.assign(lightIn(sim).position, { x: -1, z: 0 });

    expect(of('quenched', run(sim, 40))).toEqual([]);
    expect(lightIn(sim).lit).toBe(true);
  });

  it('is had by the nearer of two, whoever is listed first', () => {
    for (const first of [true, false]) {
      const near: Placed = { x: 0.6 };
      const far: Placed = { x: -1, facing: 0 };
      const sim = scene([torch(2)], [first ? near : far, first ? far : near, { x: 0, z: 0.9 }]);
      run(sim, 1, does('drop', 2));
      Object.assign(lightIn(sim).position, { x: 0.3, z: 0 });
      Object.assign((sim as RunningSim).characters[first ? 0 : 1]?.facing ?? {}, { x: -1, z: 0 });

      const events = run(sim, 40, does('interact', 0), does('interact', 1));

      expect(of('took', events)).toMatchObject([{ character: first ? 0 : 1 }]);
    }
  });

  it('is stamped out by the other side, which cannot pick it up', () => {
    const sim = scene([torch()], [{ x: 6 }, { x: 1, facing: 180, stats: GOBLIN }]);
    Object.assign(lightIn(sim), { carriedBy: null });
    Object.assign(lightIn(sim).position, { x: 0.3, y: 0.3, z: 0 });

    expect(handOf(sim, 1)).toEqual({ work: 'quench', thing: 0 });
    const events = run(sim, 37, does('interact', 1));

    expect(of('quenched', events)).toMatchObject([{ character: 1, light: 0, tick: 37 }]);
    expect(lightIn(sim)).toMatchObject({ lit: false, brightness: 0, carriedBy: null });
    // Now there is nothing for it to do there.
    expect(handOf(sim, 1).work).toBe('none');
  });
});

describe('a torch that is thrown', () => {
  it('flies to where he aims in 0.7 s and is heard there', () => {
    const sim = scene([torch()], [{}, { x: 14, facing: 0, stats: EARS }]);

    const events = run(sim, 42, aim(6, 2), does('throw'));

    expect(of('dropped', events)).toMatchObject([{ character: 0, light: 0, tick: 1 }]);
    expect(lightIn(sim).thrown).not.toBeNull();
    expect(lightIn(sim).position.x).toBeLessThan(6);
    // 8.2 m from where it falls, and he himself makes no noise.
    expect(describeSenses(sim, 1).others[0]).toMatchObject({ heard: false, stage: 'unaware' });
    step(sim);
    expect(lightIn(sim).thrown).toBeNull();
    expect(lightIn(sim).position.x).toBeCloseTo(6, 9);
    expect(lightIn(sim).position.y).toBeCloseTo(0.3, 9);
    expect(lightIn(sim).position.z).toBeCloseTo(2, 9);
    const known = describeSenses(sim, 1).others[0];
    expect(known).toMatchObject({ heard: true, sense: 'hearing', stage: 'suspicious' });
    expect(known?.place.x).toBeCloseTo(6, 9);
    step(sim);
    expect(describeSenses(sim, 1).others[0]?.heard).toBe(false);
  });

  it('leads nobody astray who hears the thrower himself', () => {
    const sim = scene([torch()], [{}, { x: 11, facing: 0, stats: EARS }]);
    run(sim, 43, aim(6, 2), does('throw'), {
      kind: 'move',
      character: 0,
      x: 1,
      z: 0,
      pace: 'run',
    });

    expect(lightIn(sim).landedAt).toBe(43);
    const known = describeSenses(sim, 1).others[0];
    expect(known).toMatchObject({ heard: true, seen: false });
    expect(known?.place.x).toBeLessThan(5);
  });

  it('goes no farther than 10 m, and straight ahead when he has not aimed', () => {
    const far = scene([torch()]);
    run(far, 50, aim(30, -0.25), does('throw'));
    expect(lightIn(far).position.x).toBeCloseTo(10.25, 6);

    const ahead = scene([torch()]);
    run(ahead, 50, does('throw'));
    expect(lightIn(ahead).position.x).toBeCloseTo(10.25, 6);
  });

  it('falls down in front of a wall, and lies on what it comes down on', () => {
    const wall = { centre: { x: 4, y: 1.5, z: 0 }, size: { x: 1, y: 3, z: 6 } };
    const before = scene([torch()], [{}], new FakeWorld([wall]));
    run(before, 50, aim(8, -0.25), does('throw'));
    expect(lightIn(before).position.x).toBeLessThan(3.5);
    expect(lightIn(before).position.x).toBeGreaterThan(3.3);
    expect(lightIn(before).position.y).toBeCloseTo(0.3, 9);

    const tomb = { centre: { x: 2, y: 0.4, z: 0 }, size: { x: 2, y: 0.8, z: 2 } };
    const on = scene([torch()], [{}], new FakeWorld([tomb]));
    run(on, 50, aim(2.8, 0), does('throw'));
    expect(lightIn(on).position.y).toBeCloseTo(1.1, 9);
  });

  it('never passes a wall', async () => {
    const boxes = [
      { centre: { x: 3, y: 1.5, z: 0 }, size: { x: 0.5, y: 3, z: 8 } },
      { centre: { x: -3, y: 0.5, z: 0 }, size: { x: 0.5, y: 1, z: 8 } },
      { centre: { x: 0, y: 0.4, z: 3 }, size: { x: 3, y: 0.8, z: 1.5 } },
      { centre: { x: 0, y: 1.5, z: 5 }, size: { x: 12, y: 3, z: 0.5 } },
    ];
    const world = new FakeWorld(boxes);
    let stopped = 0;
    await fc.assert(
      fc.property(points, between(0, 360), (at, facing) => {
        const sim = scene([torch()], [{ facing }], world);
        let last = { ...lightIn(sim).position };
        step(sim, [aim(at.x * 1.5, at.z * 1.5), does('throw')]);
        for (let tick = 0; tick < 45; tick += 1) {
          const { position } = lightIn(sim);
          // From within a hand's breadth of a face the way along it is open.
          expect(world.lineOfSight(last, position)).toBe(true);
          last = { ...position };
          step(sim);
        }
        expect(lightIn(sim).thrown).toBeNull();
        const x = last.x - at.x * 1.5;
        const z = last.z - at.z * 1.5;
        if (x * x + z * z > 1) stopped += 1;
      }),
      RUNS,
    );
    expect(stopped).toBeGreaterThan(20);
  });

  it('waits for his hand to be free', () => {
    const sim = scene([torch()]);
    run(sim, 50, { kind: 'use', character: 0, skill: 'cleave' });
    // The Cleave is over after 57 ticks, and a request waits 12.
    const events = run(sim, 20, does('throw'));

    expect(of('dropped', events)).toMatchObject([{ tick: 58 }]);
  });
});

describe('the hand that holds a torch', () => {
  it('has no guard, no parry and no skill that needs the hand, until it lets go', () => {
    const sim = scene([torch()]);
    expect(refusalOf(sim, 0, 'guard')).toBe('hands');
    expect(refusalOf(sim, 0, 'bash')).toBe('hands');
    expect(refusalOf(sim, 0, 'cleave')).toBeNull();

    const held = run(sim, 20, guard(true));
    expect(of('refused', held)).toMatchObject([{ skill: 'guard', reason: 'hands' }]);
    expect(describeCombat(sim, 0).guard.up).toBe(false);
    expect(of('refused', run(sim, 2, { kind: 'use', character: 0, skill: 'bash' }))).toMatchObject([
      { skill: 'bash', reason: 'hands' },
    ]);

    // The button is still down, so the shield comes up with the torch gone.
    run(sim, 1, does('drop'));
    expect(describeCombat(sim, 0).guard.up).toBe(true);
    expect(refusalOf(sim, 0, 'guard')).toBeNull();
    expect(refusalOf(sim, 0, 'bash')).toBeNull();
  });

  it('is one that holds a torch that is out, too', () => {
    const sim = scene([torch(0, { lit: false })]);
    expect(refusalOf(sim, 0, 'guard')).toBe('hands');
  });
});

describe('a light', () => {
  it('is put out in its time, is heard, and gives no light from that tick on', () => {
    const sim = scene([lamp(1, 0)], [{}, { x: -3, facing: 180, stats: GOBLIN }]);
    const spot = { x: 2, y: 1, z: 0 };
    expect(handOf(sim, 0)).toEqual({ work: 'quench', thing: 0 });

    const before = run(sim, 48, does('interact'));

    expect(of('quenched', before)).toEqual([]);
    expect(lightLevelAt(sim, spot)).toBeGreaterThan(0.5);
    expect(sim.characters[0]?.noise).toBe(4);
    expect(describeSenses(sim, 1).others[0]?.heard).toBe(true);
    expect(of('quenched', run(sim, 1))).toMatchObject([{ character: 0, light: 0 }]);
    expect(lightLevelAt(sim, spot)).toBe(0);
    step(sim);
    expect(sim.characters[0]?.noise).toBe(0);
  });

  it('is lit in its own time only with a torch that burns, and else by the flint', () => {
    const cold = lamp(1, 0, { lit: false }, BRAZIER);
    expect(handOf(scene([cold]), 0).work).toBe('flint');
    expect(handOf(scene([cold, torch(0, { lit: false })]), 0).work).toBe('flint');

    const sim = scene([cold, torch()]);
    const events = run(sim, 91, does('interact'));

    expect(of('kindled', events)).toMatchObject([{ character: 0, light: 0, tick: 91 }]);
    expect(lightIn(sim)).toMatchObject({ lit: true, litBy: 0 });
    expect(lightIn(sim).brightness).toBeGreaterThan(0);
  });

  it('lights a torch that has gone out, the pyre too', () => {
    for (const fire of [lamp(1, 0), lamp(1, 0, {}, PYRE)]) {
      const sim = scene([fire, torch(0, { lit: false })]);
      expect(handOf(sim, 0)).toEqual({ work: 'relight', thing: 0 });

      expect(of('kindled', run(sim, 61, does('interact')))).toMatchObject([{ light: 1 }]);
      expect(lightIn(sim, 0).lit).toBe(true);
      expect(lightIn(sim, 1).lit).toBe(true);
    }
  });

  it('lights the torches of two at once', () => {
    const cold = (by: number) => torch(by, { lit: false });
    const sim = scene([lamp(1, 0), cold(0), cold(1)], [{}, { x: 2.2, facing: 180 }]);

    const events = run(sim, 61, does('interact', 0), does('interact', 1));

    expect(of('kindled', events)).toHaveLength(2);
  });

  it('is left alone at once by one who lets go of the torch he lights it with', () => {
    const sim = scene([lamp(1, 0, { lit: false }), torch()]);
    run(sim, 20, does('interact'));
    run(sim, 1, does('drop'));

    expect(actionOf(sim, 0).kind).toBe('free');
    expect(of('kindled', run(sim, 60))).toEqual([]);
  });

  it('cannot be put out if it is the pyre, or a rune', () => {
    const rune = source({ putOut: null, kindle: null });
    for (const of of [PYRE, rune]) {
      const sim = scene([lamp(1.2, 0, {}, of)]);
      expect(handOf(sim, 0).work).toBe('none');
    }
    // Nor does a rune light a torch: only his flint does.
    expect(handOf(scene([lamp(1, 0, {}, rune), torch(0, { lit: false })]), 0).work).toBe(
      'flintTorch',
    );
  });

  it.each<[string, Command]>([
    ['a step', { kind: 'move', character: 0, x: -1, z: 0, pace: 'walk' }],
    ['the guard', guard(true)],
    ['a dodge', does('dodge')],
  ])('is left alone at %s', (_what, command) => {
    const sim = scene([lamp(1, 0)]);
    run(sim, 20, does('interact'));

    const events = run(sim, 60, command);

    expect(of('quenched', events)).toEqual([]);
    expect(lightIn(sim).lit).toBe(true);
    expect(sim.characters[0]?.noise).not.toBe(4);
  });

  it('of several in reach is the one nearest to where he aims', () => {
    for (const lights of [
      [lamp(1, 0.5), lamp(1, -0.6)],
      [lamp(1, -0.6), lamp(1, 0.5)],
    ]) {
      const sim = scene(lights);
      // Nearest to himself, as long as he aims nowhere.
      expect(lightIn(sim, handOf(sim, 0).thing).position.z).toBe(0.5);
      run(sim, 1, aim(9, -4));
      expect(lightIn(sim, handOf(sim, 0).thing).position.z).toBe(-0.6);
    }
  });

  it('is out of reach behind a wall', () => {
    const wall = { centre: { x: 0.7, y: 1.5, z: 0 }, size: { x: 0.2, y: 3, z: 4 } };
    expect(handOf(scene([lamp(1.2, 0)], [{}], new FakeWorld([wall])), 0).work).toBe('none');
  });
});

describe('a fire that burns', () => {
  const HEALTH = WARRIOR.health;
  it('sets alight who stands in it, and tells once', () => {
    const sim = scene([lamp(0, 0, {}, PYRE)], [{ x: 0.89 }, { x: 0.92, z: 2 }, { x: -0.5 }]);

    const events = run(sim, 90);

    expect(of('afflicted', events).map((event) => 'character' in event && event.character)).toEqual(
      [0, 2],
    );
    expect(of('afflicted', events)[0]).toMatchObject({ effect: 'burning', by: null, tick: 1 });
    expect(describeCombat(sim, 0).health).toBe(HEALTH - 5);
    expect(describeCombat(sim, 1).health).toBe(HEALTH);
    // It ends five seconds after he has left.
    run(sim, 60, { kind: 'move', character: 0, x: 1, z: 0, pace: 'run' });
    run(sim, 300);
    const left = describeCombat(sim, 0).health;
    expect(describeEffects(sim, 0)).toEqual([]);
    run(sim, 60);
    expect(describeCombat(sim, 0).health).toBe(left);
  });

  it('kills, and nobody did it', () => {
    const sim = scene(
      [lamp(0, 0, {}, PYRE)],
      [{ stats: { ...WARRIOR, health: 5 } }, { x: 9, stats: GOBLIN }],
    );

    const events = run(sim, 70);

    expect(of('died', events)).toMatchObject([{ character: 0, by: null }]);
    expect(of('ended', events)).toMatchObject([{ winner: 'greenskins' }]);
  });

  it('burns nobody while it is out', () => {
    const sim = scene([lamp(0, 0, { lit: false }, PYRE)]);
    expect(run(sim, 60)).toEqual([]);
  });

  it('is refused by a run that has not got its effect', () => {
    const cold = source({ burns: { radius: 1, edge: 0.45, effect: 'frozen' } });
    expect(() => scene([lamp(0, 0, {}, cold)])).toThrow('frozen');
  });
});

describe('a light that is not expected', () => {
  const noted = (sim: Sim, light = 0) => describeSenses(sim, 1).lights[light];
  const watcher: Placed = { x: 20, facing: 0, stats: GOBLIN };

  it('is a torch in the hand of an enemy, at 24 m and on every side', () => {
    const sim = scene([torch()], [{}, watcher]);
    run(sim, 1);
    expect(noted(sim)).toMatchObject({ expected: true, tick: 1 });
    // Still there, it is no news. Once it has moved by more than a metre it is.
    run(sim, 10);
    expect(noted(sim)?.tick).toBe(1);
    run(sim, 30, { kind: 'move', character: 0, x: 1, z: 0, pace: 'walk' });
    expect(noted(sim)?.tick).toBeGreaterThan(11);

    const far = scene([torch()], [{}, { ...watcher, x: 24.5 }]);
    run(far, 1);
    expect(noted(far)).toMatchObject({ expected: false, tick: 0 });
  });

  it('is not one that has burned from the start, nor one of its own side', () => {
    const sim = scene([lamp(3, 0), torch(1)], [{}, { ...watcher, x: 5 }]);
    run(sim, 60, { kind: 'move', character: 1, x: 1, z: 0, pace: 'run' });

    expect(noted(sim)?.tick).toBe(0);
    expect(noted(sim, 1)?.tick).toBe(0);
  });

  it('is one that somebody lights, but not one that a wall hides', () => {
    const wall = { centre: { x: 3, y: 2, z: 0 }, size: { x: 0.5, y: 4, z: 20 } };
    for (const [world, seen] of [
      [open, true],
      [new FakeWorld([wall]), false],
    ] as const) {
      const sim = scene([lamp(1, 0, { lit: false }), torch(0)], [{}, { ...watcher, x: 8 }], world);
      run(sim, 62, does('interact'));

      expect(lightIn(sim).lit).toBe(true);
      expect(noted(sim)?.tick).toBe(seen ? 61 : 0);
    }
  });
});

it('is counted by the hash, all of it', () => {
  const sim = scene([torch(), lamp(3, 0)]);
  const before = hashSim(sim);
  const light = lightIn(sim, 1);
  const thrown = { from: light.position, stop: light.position, to: light.position, since: 0 };
  for (const change of [
    { carriedBy: 0 },
    { lastCarrier: 0 },
    { litBy: 0 },
    { landedAt: 3 },
    { thrown },
  ]) {
    const was = { ...light };
    Object.assign(light, change);
    expect(hashSim(sim), JSON.stringify(change)).not.toBe(before);
    Object.assign(light, was);
  }
  expect(hashSim(sim)).toBe(before);
});
