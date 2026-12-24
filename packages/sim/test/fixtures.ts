import type { Character, LightSource, Skill, Spawn } from '@mastema/contracts';
import * as fc from 'fast-check';

import type { CharacterSpawn, LightPlacement, Point, SimRules } from '../src';
import { FakeWorld } from '../src/testing/fake-world';

export const RUNS = { seed: 319, numRuns: 100 };

/** A torch with the values in content/, steady unless a test asks for flicker. */
export function source(overrides: Partial<LightSource> = {}): LightSource {
  return {
    id: 'torch',
    colour: [1, 0.55, 0.22],
    brightness: 1,
    reach: 10,
    flicker: { amount: 0, perSecond: 0 },
    canBePutOut: true,
    castsShadows: true,
    shape: { kind: 'point' },
    drawnAs: 'flame',
    ...overrides,
  };
}

export const flickering = source({ flicker: { amount: 0.23, perSecond: 1.75 } });

export const seeds = fc.integer({ min: 0, max: 0xffffffff });

/**
 * A number spread evenly over the range, with the ends turning up often. Not `fc.double`: it is even
 * over bit patterns, so nearly all its values are next to 0 and most lights would give no light.
 */
export function between(min: number, max: number) {
  const steps = 1_000_000;
  return fc.oneof(
    { weight: 1, arbitrary: fc.constantFrom(min, max) },
    {
      weight: 9,
      arbitrary: fc.nat(steps).map((step) => min + ((max - min) * step) / steps),
    },
  );
}

/** Points in a space the size of a room, so that lights often reach them. */
export const points: fc.Arbitrary<Point> = fc.record({
  x: between(-8, 8),
  y: between(-8, 8),
  z: between(-8, 8),
});

export const placements: fc.Arbitrary<LightPlacement> = fc.record({
  source: fc
    .record({
      brightness: between(0, 3),
      reach: between(0.1, 30),
      amount: between(0, 1),
      perSecond: between(0, 40),
    })
    .map(({ brightness, reach, amount, perSecond }) =>
      source({ brightness, reach, flicker: { amount, perSecond } }),
    ),
  position: points,
  lit: fc.boolean(),
});

/** A world with nothing in it. */
export const open = new FakeWorld([]);

/** The numbers of content/combat/rules.json and content/senses/rules.json. */
export const RULES: SimRules = {
  combat: {
    id: 'rules',
    commitmentShare: 0.6,
    rear: { arc: 120, damage: 1.5 },
    guard: { walkShare: 0.6, energyShare: 0.5, atLeast: 0.2, breakStagger: 1 },
    parry: { window: 0.2, rearm: 0.75, stagger: 1.2 },
    feint: { energy: 10, recovery: 0.15 },
    energy: { perSecond: 20, delay: 1 },
    buffer: 0.2,
    runAngle: 45,
    targetRadius: 3,
  },
  senses: {
    id: 'rules',
    noise: { standing: 0, sneaking: 2, walking: 6, running: 12, fighting: 20 },
    alertAfter: 0.5,
    searchAfter: 1.5,
    searchFor: 8,
    investigateAfter: 1,
  },
};

export const WARRIOR: Character = {
  id: 'warrior',
  side: 'adventurers',
  radius: 0.4,
  height: 1.8,
  eyeHeight: 1.6,
  health: 100,
  energy: 100,
  speed: { sneak: 1.5, walk: 3, run: 5 },
  turnSpeed: 540,
  sight: { cone: 120, lit: 14, dark: 6, around: 2 },
  hearing: 1,
  guard: { arc: 150, costFactor: 1 },
  dodge: { energy: 25, distance: 3, duration: 0.3, invulnerable: 0.25, recovery: 0.15 },
  carry: { forward: 0.25, left: 0.25, height: 1.5 },
  skills: ['cleave'],
};

export const GOBLIN: Character = {
  id: 'goblin-skirmisher',
  side: 'greenskins',
  radius: 0.3,
  height: 1.2,
  eyeHeight: 1.05,
  health: 60,
  energy: 70,
  speed: { sneak: 1.8, walk: 3.4, run: 5.6 },
  turnSpeed: 720,
  sight: { cone: 110, lit: 14, dark: 6, around: 2 },
  hearing: 1.3,
  guard: { arc: 120, costFactor: 1.5 },
  dodge: { energy: 25, distance: 2.5, duration: 0.3, invulnerable: 0.25, recovery: 0.15 },
  carry: { forward: 0.2, left: 0.2, height: 1 },
  skills: ['cleave'],
};

export const CLEAVE: Skill = {
  id: 'cleave',
  name: 'Cleave',
  aim: { kind: 'cone', reach: 2.2, arc: 100 },
  timing: 'instant',
  windup: 0.45,
  active: 0.1,
  recovery: 0.4,
  energy: 15,
  damage: 20,
  guardCost: 20,
  stagger: 0.25,
  interrupts: false,
  cooldown: 0,
  walkShare: 0.3,
  leap: 0,
};

/** A character to put into a new simulation, at a point on the floor. */
export function spawn(
  character: Character,
  x: number,
  z: number,
  facing = 0,
  control: Spawn['control'] = 'player',
): CharacterSpawn {
  return {
    character,
    skills: [CLEAVE],
    // A dummy that waits a minute: under `brain` control it does nothing that a short test would see.
    personality: { id: 'training-dummy', brain: 'dummy', everySeconds: 60 },
    control,
    position: { x, y: 0, z },
    facing,
  };
}
