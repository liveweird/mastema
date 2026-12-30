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
    castsShadows: true,
    shape: { kind: 'point' },
    drawnAs: 'flame',
    putOut: { seconds: 0.8, noise: 4 },
    kindle: { seconds: 1, noise: 4 },
    burns: null,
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
    guard: { walkShare: 0.6, drain: 5, atLeast: 0.2, breakStagger: 1 },
    parry: { window: 0.2, rearm: 0.75 },
    feint: { energy: 10, recovery: 0.15 },
    energy: { perSecond: 20, delay: 1 },
    buffer: 0.2,
    runAngle: 45,
    targetRadius: 3,
    staggered: { damage: 1 },
    hand: { reach: 1.5, arc: 120, above: 2.5, below: 0.5, pickUp: 0.6 },
    fall: { gravity: 20, safe: 1, damagePerMetre: 15, stagger: 0.4, noise: 14 },
    blowHeight: 1.2,
    door: { seconds: 0.5, noise: 6, quiet: { seconds: 1.2, noise: 2 } },
    web: { burn: { seconds: 0.3, noise: 2 }, radius: 0.45 },
    fire: {
      lights: 3,
      heat: 1.5,
      rise: 1.2,
      landed: 1,
      share: 2.5,
      grows: 0.35,
      most: 2,
      swells: 0.7,
      glides: 3,
    },
    exit: { seconds: 2, noise: 6 },
    torch: {
      lies: 0.3,
      letGoStagger: 0.5,
      putOut: { seconds: 0.6, noise: 4 },
      throw: { range: 10, seconds: 0.7, noise: 8 },
    },
  },
  senses: {
    id: 'rules',
    noise: { standing: 0, sneaking: 2, walking: 6, running: 12, fighting: 20 },
    alertAfter: 0.5,
    searchAfter: 1.5,
    searchFor: 8,
    investigateAfter: 1,
    readsFullFrom: 0.5,
    sneakerAround: 0.5,
    door: { muffles: 10 },
  },
  // No rule reads these yet: a test of one that does brings its own.
  effects: {},
  ammunition: {},
  groups: {
    id: 'rules',
    near: 8,
    call: { reach: 25, heeded: 10 },
    keeps: { foe: 0.5, role: 1 },
    fear: { lostHealth: 0.6, alone: 0.3, fallen: 0.25, fallenWithin: 10, wound: 0.1, ally: 0.15 },
    flight: { seconds: 4, cornered: 3 },
    clearOfAllies: 0.6,
  },
};

/** What the characters here are alike in, beyond what a test is about. */
const HARDY = {
  poise: { factor: 1, least: 0 },
  resists: { slash: 1, pierce: 1, blunt: 1 },
  tread: 1,
};

/** What a skill that only strikes says of everything else. */
export const PLAIN = {
  harm: 'slash' as const,
  ambush: 1,
  quiet: false,
  quenches: false,
  needsHand: false,
  reckless: false,
  call: false,
  treats: false,
  ammunition: null,
  channel: null,
  gives: [],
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
  sight: { cone: 120, lit: 14, dark: 6, around: 2, flame: 24, readsLate: 0.15 },
  hearing: 1,
  guard: { arc: 150, costFactor: 1, parryStagger: 1.2 },
  dodge: { energy: 25, distance: 3, duration: 0.3, invulnerable: 0.25, recovery: 0.15 },
  carry: { forward: 0.25, left: 0.25, height: 1.5 },
  skills: ['cleave'],
  shield: true,
  ...HARDY,
  supplies: { ammunition: [], bandages: 3 },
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
  sight: { cone: 110, lit: 14, dark: 6, around: 2, flame: 24, readsLate: 0.05 },
  hearing: 1.3,
  guard: { arc: 120, costFactor: 1.5, parryStagger: 0.9 },
  dodge: { energy: 25, distance: 2.5, duration: 0.3, invulnerable: 0.25, recovery: 0.15 },
  carry: { forward: 0.2, left: 0.2, height: 1 },
  skills: ['cleave'],
  shield: true,
  ...HARDY,
  supplies: { ammunition: [], bandages: 0 },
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
  ...PLAIN,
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
