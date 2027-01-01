// The swap: a torch is put away, which puts it out, for what the second hand holds otherwise, and
// taken into the hand again, dark (docs/design/light.md, "Carried lights").
import type { LightSource, RoomDoorway } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  actionOf,
  type Command,
  createSim,
  describeCombat,
  handOf,
  hashSim,
  type IWorldQuery,
  type LightPlacement,
  lightLevelAt,
  refusalOf,
  type Sim,
  type SimEvent,
  step,
  workOf,
} from '../src';
import { stagger } from '../src/combat/actions';
import { inTheWay } from '../src/doors';
import type { RunningLight, RunningSim } from '../src/sim';
import { FakeWorld } from '../src/testing/fake-world';
import { CLEAVE, GOBLIN, ofKind, placed, type Placed, RULES } from './combat/fixtures';
import { open, source } from './fixtures';
import { hashByBytes } from './reference/hash-by-bytes';
import { slab } from './walks';

/** The ticks of a swap, by `RULES`: 0.5 s. */
const SWAP = 30;

const BASH = { ...CLEAVE, id: 'bash', needsHand: true };
const BRAZIER: LightSource = source({
  id: 'brazier',
  putOut: { seconds: 2, noise: 8 },
  kindle: { seconds: 1.5, noise: 4 },
});

const torch = (carriedBy = 0, lit = true): LightPlacement => ({
  source: source(),
  position: { x: 0, y: 0, z: 0 },
  carriedBy,
  lit,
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
    rules: RULES,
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

const does = (kind: 'swap' | 'drop' | 'throw' | 'interact' | 'dodge', character = 0): Command => ({
  kind,
  character,
});
const walk = (x: number, z: number, character = 0): Command => ({
  kind: 'move',
  character,
  x,
  z,
  pace: 'walk',
});
const guard = (up: boolean): Command => ({ kind: 'guard', character: 0, up });

const running = (sim: Sim): RunningSim => sim as RunningSim;
const lightIn = (sim: Sim, place = 0): RunningLight => running(sim).lights[place] ?? expect.fail();
const who = (sim: Sim, id = 0) => running(sim).characters[id] ?? expect.fail();
/** A swap that has been made: the torch of character 0 is put away. */
const stowed = (sim: Sim): Sim => {
  run(sim, SWAP + 1, does('swap'));
  expect(lightIn(sim).stowed).toBe(true);
  return sim;
};

describe('putting a torch away', () => {
  it('takes 0.5 s, puts it out and tells of it as a swap alone', () => {
    const sim = scene([torch()]);
    const near = { x: 1, y: 0.1, z: 0 };

    const before = run(sim, SWAP, does('swap'));

    expect(workOf(sim, 0)).toBe('swap');
    expect(ofKind(before, 'swapped')).toEqual([]);
    expect(lightIn(sim)).toMatchObject({ lit: true, stowed: false });
    expect(lightLevelAt(sim, near)).toBeGreaterThan(0.5);

    const after = run(sim, 1);

    expect(ofKind(after, 'swapped')).toMatchObject([
      { character: 0, light: 0, stowed: true, quenched: true, tick: SWAP + 1 },
    ]);
    expect(ofKind(after, 'quenched')).toEqual([]);
    expect(lightIn(sim)).toMatchObject({ lit: false, brightness: 0, carriedBy: 0, stowed: true });
    expect(lightLevelAt(sim, near)).toBe(0);
    expect(actionOf(sim, 0).kind).toBe('free');
  });

  it('is silent', () => {
    const sim = scene([torch()]);
    for (let tick = 0; tick <= SWAP; tick += 1) {
      step(sim, tick === 0 ? [does('swap')] : []);
      expect(who(sim).noise).toBe(0);
    }
  });

  it('gives him the guard and a skill that needs the hand', () => {
    const sim = scene([torch()]);
    expect(refusalOf(sim, 0, 'guard')).toBe('hands');
    expect(refusalOf(sim, 0, 'bash')).toBe('hands');

    stowed(sim);

    expect(refusalOf(sim, 0, 'guard')).toBeNull();
    expect(refusalOf(sim, 0, 'bash')).toBeNull();
    run(sim, 1, guard(true));
    expect(describeCombat(sim, 0).guard.up).toBe(true);
  });

  it('goes with him, and is still his', () => {
    const sim = stowed(scene([torch()]));

    run(sim, 30, walk(1, 0));

    expect(lightIn(sim)).toMatchObject({ carriedBy: 0, lastCarrier: 0 });
    expect(lightIn(sim).position.x).toBeCloseTo(who(sim).position.x + 0.25, 6);
  });

  it('is taken into the hand again, dark, by another 0.5 s', () => {
    const sim = stowed(scene([torch()]));

    const events = run(sim, SWAP + 1, does('swap'));

    expect(ofKind(events, 'swapped')).toMatchObject([{ stowed: false, quenched: false }]);
    expect(lightIn(sim)).toMatchObject({ lit: false, stowed: false, carriedBy: 0 });
    expect(refusalOf(sim, 0, 'guard')).toBe('hands');
    // It is his to light with the flint.
    expect(handOf(sim, 0)).toEqual({ work: 'flintTorch', thing: 0 });
  });

  it('leaves a dark torch dark, and says that it put nothing out', () => {
    const sim = scene([torch(0, false)]);

    const events = run(sim, SWAP + 1, does('swap'));

    expect(ofKind(events, 'swapped')).toMatchObject([{ stowed: true, quenched: false }]);
  });

  it('is what a skill with no hand free asks for no longer', () => {
    const sim = stowed(scene([torch()]));

    const events = run(sim, 2, { kind: 'use', character: 0, skill: 'bash' });

    expect(ofKind(events, 'refused')).toEqual([]);
    expect(actionOf(sim, 0).kind).toBe('attack');
  });
});

describe('one who swaps', () => {
  it('stands still where he walked, and walks on', () => {
    const sim = scene([torch()]);
    run(sim, 10, walk(1, 0));
    const from = who(sim).position.x;

    run(sim, SWAP, does('swap'));

    expect(who(sim).position.x).toBe(from);
    expect(lightIn(sim).stowed).toBe(false);
    run(sim, 1);
    expect(lightIn(sim).stowed).toBe(true);
    run(sim, 10);
    expect(who(sim).position.x).toBeGreaterThan(from + 0.1);
  });

  it.each([
    ['a second key beside the first', walk(1, 1)],
    ['the walk let go', walk(0, 0)],
  ])('goes on through %s', (_what, command) => {
    const sim = scene([torch()]);
    run(sim, 10, walk(1, 0));
    run(sim, 5, does('swap'));

    run(sim, SWAP - 4, command);

    expect(lightIn(sim).stowed).toBe(true);
  });

  it.each([
    ['a walk that is new', [[walk(1, 0)]]],
    ['a walk another way', [[walk(0, 1)]]],
    ['the walk let go and asked again', [[walk(0, 0)], [walk(1, 0)]]],
    ['a guard that is new', [[guard(true)]]],
    ['a dodge', [[does('dodge')]]],
  ] as const)('breaks it off by %s, with nothing changed', (what, then) => {
    const sim = scene([torch()]);
    if (what === 'a walk another way' || what === 'the walk let go and asked again') {
      run(sim, 10, walk(1, 0));
    }
    run(sim, 5, does('swap'));

    for (const commands of then) run(sim, 1, ...commands);
    const events = run(sim, SWAP + 20);

    expect(ofKind(events, 'swapped')).toEqual([]);
    expect(lightIn(sim)).toMatchObject({ lit: true, stowed: false, carriedBy: 0 });
  });

  it('breaks it off by a stagger, with nothing changed', () => {
    const sim = scene([torch()]);
    run(sim, 5, does('swap'));

    stagger(running(sim), who(sim), RULES, 12, null);
    const events = run(sim, SWAP + 20);

    expect(ofKind(events, 'swapped')).toEqual([]);
    expect(lightIn(sim)).toMatchObject({ lit: true, stowed: false, carriedBy: 0 });
  });

  it('keeps a guard that he holds down, and holds it through', () => {
    const sim = stowed(scene([torch()]));
    run(sim, 20, guard(true));

    run(sim, 5, does('swap'));
    expect(describeCombat(sim, 0).guard.up).toBe(false);
    run(sim, SWAP);

    expect(lightIn(sim).stowed).toBe(false);
    expect(describeCombat(sim, 0).guard.up).toBe(false);
  });

  it('waits while he is busy, and is then made', () => {
    const sim = scene([torch()]);
    run(sim, 50, { kind: 'use', character: 0, skill: 'cleave' });

    const events = run(sim, 60, does('swap'));

    // The Cleave is over after 57 ticks, and a request waits 12.
    expect(ofKind(events, 'swapped')).toMatchObject([{ tick: 58 + SWAP }]);
  });

  it('is told off where he has no torch on him', () => {
    for (const lights of [[], [torch(1)]]) {
      const sim = scene(lights, [{}, { x: 6, stats: GOBLIN }]);

      expect(ofKind(run(sim, 2, does('swap')), 'refused')).toMatchObject([
        { character: 0, skill: 'swap', reason: 'nothing' },
      ]);
      expect(actionOf(sim, 0).kind).toBe('free');
    }
  });

  it('is told off where his torch lies on the floor', () => {
    const sim = scene([torch()]);
    run(sim, 1, does('drop'));

    expect(ofKind(run(sim, 2, does('swap')), 'refused')).toMatchObject([
      { skill: 'swap', reason: 'nothing' },
    ]);
    expect(lightIn(sim)).toMatchObject({ lit: true, stowed: false });
  });

  it('breaks it off as he lets the torch fall', () => {
    const sim = scene([torch()]);
    run(sim, 5, does('swap'));

    run(sim, 1, does('drop'));
    const events = run(sim, SWAP + 5);

    expect(ofKind(events, 'swapped')).toEqual([]);
    expect(actionOf(sim, 0).kind).toBe('free');
    expect(lightIn(sim)).toMatchObject({ carriedBy: null, lit: true, stowed: false });
  });

  it('goes on with taking it as he asks to let fall what he does not hold', () => {
    const sim = stowed(scene([torch()]));
    run(sim, 5, does('swap'));

    const refused = run(sim, 1, does('drop'));
    run(sim, SWAP);

    expect(ofKind(refused, 'refused')).toMatchObject([{ skill: 'drop', reason: 'nothing' }]);
    expect(lightIn(sim).stowed).toBe(false);
  });
});

describe('a torch that is put away', () => {
  it('is let fall by no stagger, where one in the hand is', () => {
    for (const away of [false, true]) {
      const sim = scene([torch()]);
      if (away) stowed(sim);

      stagger(running(sim), who(sim), RULES, 40, null);
      run(sim, 1);

      expect(lightIn(sim).carriedBy).toBe(away ? 0 : null);
    }
  });

  it('can be neither let fall nor thrown', () => {
    const sim = stowed(scene([torch()]));

    const events = run(sim, 2, does('drop'), does('throw'));

    expect(ofKind(events, 'refused').map(({ skill, reason }) => [skill, reason])).toEqual([
      ['drop', 'nothing'],
      ['throw', 'nothing'],
    ]);
    expect(lightIn(sim)).toMatchObject({ carriedBy: 0, stowed: true });
  });

  it.each([
    ['on the floor', slab(-10, 10, -10, 10, 0), 0],
    ['in the air over a drop', slab(-10, 10, -10, 10, -4), 2],
  ])('stays with him as he dies %s', (_what, floor, height) => {
    const killer = { ...CLEAVE, id: 'kill', windup: 0.2, damage: 1000, energy: 0 };
    const sim = scene(
      [torch()],
      [{ y: height }, { x: 1.2, y: height, facing: 180, stats: GOBLIN, skills: [killer] }],
      new FakeWorld([floor, ...(height > 0 ? [slab(-1, 1.6, -1, 1, height)] : [])]),
    );
    stowed(sim);

    run(sim, 60, { kind: 'use', character: 1, skill: 'kill' });

    expect(who(sim).dead).toBe(true);
    expect(lightIn(sim)).toMatchObject({ carriedBy: 0, stowed: true, lit: false });
  });

  it('is the one torch of him: his hand takes none off the floor', () => {
    const sim = scene([torch(0), torch(1)], [{}, { x: 0.6, z: 0.8 }]);
    stowed(sim);
    run(sim, 1, does('drop', 1));

    expect(lightIn(sim, 1).carriedBy).toBeNull();
    expect(handOf(sim, 0).work).not.toBe('torch');
    run(sim, 60, does('interact'));
    expect(lightIn(sim, 1).carriedBy).toBeNull();
  });

  it('is found by no hand: neither to light nor as his dark torch', () => {
    const sim = stowed(scene([torch()]));

    expect(handOf(sim, 0).work).toBe('none');
  });

  it('leaves his hand free to light his flint at a brazier, and not to light that torch', () => {
    const sim = stowed(
      scene([torch(), { source: BRAZIER, position: { x: 1, y: 1.5, z: 0 }, lit: false }]),
    );

    expect(handOf(sim, 0)).toEqual({ work: 'flint', thing: 1 });
  });

  it('holds no door', () => {
    const doorway: RoomDoorway = {
      centre: { x: 0.25, y: 1.5, z: -0.25 },
      size: { x: 1, y: 3, z: 1 },
      between: [0, 1],
      door: 'open',
    };
    const sim = createSim({
      seed: 1,
      world: open,
      lights: [torch()],
      rules: RULES,
      doorways: [doorway],
      characters: [placed({ x: 6, skills: [CLEAVE] })],
    });
    // A torch that lies there would hold it.
    Object.assign(lightIn(sim).position, { x: 0.25, y: 0.3, z: -0.25 });
    Object.assign(lightIn(sim), { carriedBy: null });
    expect(inTheWay(running(sim), 0)).toBe(true);

    Object.assign(lightIn(sim), { carriedBy: 0, stowed: true, lit: false });

    expect(inTheWay(running(sim), 0)).toBe(false);
  });
});

describe('the hash of a run', () => {
  it('differs while a torch is put away, and is that of the reference', () => {
    const kept = scene([torch(0, false)]);
    const away = scene([torch(0, false)]);
    run(kept, SWAP + 1);
    stowed(away);
    expect(hashSim(away)).not.toBe(hashSim(kept));
    expect(hashSim(away)).toBe(hashByBytes(away));

    lightIn(away).stowed = false;
    const unmarked = hashSim(away);
    lightIn(away).stowed = true;
    expect(hashSim(away)).not.toBe(unmarked);
  });
});
