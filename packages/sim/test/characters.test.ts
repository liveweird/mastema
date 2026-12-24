// What a new simulation holds, what a command leaves behind, and what each folder says of itself.
import type { Feel } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  type Command,
  createSim,
  describeBrain,
  describeCombat,
  describeSenses,
  hasNoticed,
  lightLevelAt,
  RULES_VERSION,
  type Sim,
  type SimEvent,
  type SimEventKind,
  step,
} from '../src';
import { FakeWorld } from '../src/testing/fake-world';
import { CLEAVE, GOBLIN, open, RULES, source, spawn, WARRIOR } from './fixtures';
import { block } from './walks';

const two = () =>
  createSim({
    seed: 1,
    world: open,
    lights: [],
    rules: RULES,
    characters: [spawn(WARRIOR, 0, 0, 90), spawn(GOBLIN, 3, 0, 270, 'brain')],
  });

const intent = (sim: Sim, id = 0) => sim.characters[id]?.intent;

describe('a new simulation', () => {
  it('numbers its characters in the order given, standing as they were put', () => {
    const sim = two();

    expect(
      sim.characters.map(({ id, control, dead, noise }) => [id, control, dead, noise]),
    ).toEqual([
      [0, 'player', false, 0],
      [1, 'brain', false, 0],
    ]);
    expect(sim.characters[0]?.position).toEqual({ x: 0, y: 0, z: 0 });
    expect(sim.characters[0]?.facing).toEqual({ x: 0, z: 1 });
    expect(sim.characters[1]?.facing.x).toBeCloseTo(0, 15);
    expect(sim.characters[1]?.facing.z).toBe(-1);
    expect(sim.events).toEqual([]);
  });

  it('gives each character its own copy of its numbers', () => {
    const content = structuredClone(WARRIOR);
    const skills = [structuredClone(CLEAVE)];
    const position = { x: 1, y: 0, z: 2 };
    const sim = createSim({
      seed: 1,
      world: open,
      lights: [],
      rules: RULES,
      characters: [{ ...spawn(content, 0, 0), skills, position }],
    });

    content.speed.walk = 99;
    position.x = 99;
    for (const skill of skills) skill.damage = 99;

    const [character] = sim.characters;
    expect(character?.stats).toEqual(WARRIOR);
    expect(character?.skills).toEqual([CLEAVE]);
    expect(character?.position).toEqual({ x: 1, y: 0, z: 2 });
  });

  it.each([
    ['in a wall', new FakeWorld([block(0.3, 1, -1, 1)]), [spawn(WARRIOR, 0, 0)]],
    ['within 1 cm of a wall', new FakeWorld([block(0.405, 1, -1, 1)]), [spawn(WARRIOR, 0, 0)]],
    ['in another', open, [spawn(WARRIOR, 0, 0), spawn(GOBLIN, 0.5, 0)]],
  ])('refuses a character that would start %s', (_where, world, characters) => {
    expect(() => createSim({ seed: 1, world, lights: [], rules: RULES, characters })).toThrow(
      'no room',
    );
  });

  it('does not notice when the rules or a light source are changed afterwards', () => {
    const run = (change: boolean) => {
      const rules = structuredClone(RULES);
      const light = structuredClone(source());
      const sim = createSim({
        seed: 1,
        world: open,
        lights: [{ source: light, position: { x: 0, y: 1, z: 0 } }],
        rules,
        // Running at 60 degrees from the facing: too far for a run.
        characters: [spawn(WARRIOR, 0, 0, 0)],
      });
      if (change) {
        Object.assign(rules.combat, { runAngle: 90 });
        Object.assign(light, { brightness: 0 });
      }
      for (let tick = 0; tick < 5; tick++) {
        step(sim, [{ kind: 'move', character: 0, x: 0.5, z: Math.sqrt(0.75), pace: 'run' }]);
      }
      return { position: sim.characters[0]?.position, brightness: sim.lights[0]?.brightness };
    };

    expect(run(true)).toEqual(run(false));
  });

  it('answers the light level from its own world', () => {
    const lights = [{ source: source(), position: { x: 0, y: 1, z: 0 } }];
    const behind = { x: 3, y: 1, z: 0 };
    const world = new FakeWorld([block(1, 2, -1, 1)]);
    const sim = createSim({ seed: 1, world, lights });

    expect(lightLevelAt(sim, behind)).toBe(0);
    expect(lightLevelAt(sim, behind, open)).toBeGreaterThan(0);
  });
});

describe('a command', () => {
  it('is held until another replaces it, the move as a unit direction', () => {
    const sim = two();

    step(sim, [
      { kind: 'move', character: 0, x: 0, z: -5, pace: 'sneak' },
      { kind: 'aim', character: 0, x: 4, z: 5 },
      { kind: 'guard', character: 0, up: true },
    ]);
    step(sim);

    expect(intent(sim)).toMatchObject({
      move: { x: 0, z: -1 },
      pace: 'sneak',
      aiming: true,
      aim: { x: 4, z: 5 },
      guard: true,
    });

    step(sim, [{ kind: 'guard', character: 0, up: false }]);
    expect(intent(sim)?.guard).toBe(false);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'to move by %s is to stand, also when it comes back from a file',
    (nowhere) => {
      const command: Command = { kind: 'move', character: 0, x: nowhere, z: 1, pace: 'walk' };
      const live = two();
      const replayed = two();

      step(live, [command]);
      step(replayed, [JSON.parse(JSON.stringify(command)) as Command]);

      expect(intent(live)?.move).toEqual({ x: 0, z: 0 });
      expect(intent(replayed)?.move).toEqual({ x: 0, z: 0 });
    },
  );

  it('counts the last of its kind given on a tick', () => {
    const sim = two();

    step(sim, [
      { kind: 'move', character: 0, x: 1, z: 0, pace: 'walk' },
      { kind: 'move', character: 0, x: 0, z: 1, pace: 'run' },
    ]);

    expect(intent(sim)).toMatchObject({ move: { x: 0, z: 1 }, pace: 'run' });
  });

  it('for a skill or a dodge waits, one at a time, with the tick it came', () => {
    const sim = two();
    expect(intent(sim)?.request).toBe('none');

    step(sim, [{ kind: 'use', character: 0, skill: 'cleave' }]);
    expect(intent(sim)).toMatchObject({ request: 'use', skill: 'cleave', requestedAt: 1 });

    step(sim, [{ kind: 'dodge', character: 0 }]);
    expect(intent(sim)).toMatchObject({ request: 'dodge', skill: '', requestedAt: 2 });
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])('with %s in it moves and aims nobody', (bad) => {
    const sim = two();
    step(sim, [
      { kind: 'move', character: 0, x: 1, z: 0, pace: 'walk' },
      { kind: 'aim', character: 0, x: 5, z: 5 },
    ]);

    step(sim, [
      { kind: 'move', character: 0, x: bad, z: 0, pace: 'walk' },
      { kind: 'aim', character: 0, x: bad, z: 0 },
    ]);

    expect(intent(sim)).toMatchObject({ move: { x: 0, z: 0 }, aiming: true, aim: { x: 5, z: 5 } });
  });

  it.each([1e300, 1e-300])('takes a direction of length %s as a direction', (size) => {
    const sim = two();

    step(sim, [{ kind: 'move', character: 0, x: size, z: -size, pace: 'walk' }]);

    expect(intent(sim)?.move.x).toBeCloseTo(Math.SQRT1_2, 12);
    expect(intent(sim)?.move.z).toBeCloseTo(-Math.SQRT1_2, 12);
  });

  it.each([2, -1])('for character %s, who is not there, is refused', (character) => {
    const command: Command = { kind: 'dodge', character };

    expect(() => {
      step(two(), [command]);
    }).toThrow('no character');
  });
});

describe('the events', () => {
  it('are emptied at each tick', () => {
    const sim = two();
    (sim.events as SimEvent[]).push({ kind: 'ended' });

    step(sim);

    expect(sim.events).toEqual([]);
  });

  it('are of the kinds that feel answers', () => {
    type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
    // The type check fails when the two drift apart.
    const same: Same<SimEventKind, keyof Feel['events']> = true;

    expect(same).toBe(true);
  });
});

describe('the folders of the later slices', () => {
  it('let everyone notice everyone else, until the senses are built', () => {
    const sim = two();
    expect(hasNoticed(sim, 0, 1)).toBe(false);

    step(sim);

    expect(hasNoticed(sim, 0, 1)).toBe(true);
    expect(hasNoticed(sim, 1, 0)).toBe(true);
    expect(hasNoticed(sim, 0, 0)).toBe(false);
  });

  it('each describe what they keep about a character', () => {
    const sim = two();
    step(sim);

    expect(describeSenses(sim, 0)).toEqual({ noticed: [1] });
    expect(describeCombat(sim, 0)).toEqual({});
    expect(describeBrain(sim, 0)).toEqual({ random: expect.any(Number) as number });
    // Each draws from a generator of its own.
    expect(describeBrain(sim, 0)).not.toEqual(describeBrain(sim, 1));
  });

  it('describe nobody who is not there', () => {
    const sim = two();

    for (const describeIt of [describeSenses, describeCombat, describeBrain]) {
      expect(() => describeIt(sim, 2)).toThrow('no character');
    }
  });
});

it('states the version of its rules', () => {
  expect(RULES_VERSION).toBe(1);
});
