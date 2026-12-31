// The effects of content/effects and short ways to set up a fight with them.
import type { Character, Effect, Skill } from '@mastema/contracts';

import { createSim, type Sim, type SimRules, step } from '../../src';
import type { RunningSim } from '../../src/sim';
import { open, RULES } from '../fixtures';
import { CLEAVE, GOBLIN, placed, type Placed, STAB, WARRIOR } from '../combat/fixtures';

const NOTHING = {
  speed: 1,
  dodgeDistance: 1,
  windup: 1,
  sightCone: 1,
  sightRange: 1,
  stagger: 1,
};

export function effect(
  id: string,
  { multiplies, ...rest }: Partial<Omit<Effect, 'multiplies'>> & { multiplies?: object } = {},
): Effect {
  return {
    id,
    name: id,
    multiplies: { ...NOTHING, ...multiplies },
    harm: null,
    lasts: null,
    stacks: 1,
    wound: false,
    bandage: false,
    rolledOut: false,
    canDodge: true,
    ...rest,
  };
}

export const EFFECTS: Readonly<Record<string, Effect>> = Object.fromEntries(
  [
    effect('bleeding', {
      harm: { health: 1, every: 1 },
      lasts: 20,
      stacks: 3,
      bandage: true,
    }),
    effect('poison', { harm: { health: 1, every: 1 }, lasts: 6 }),
    effect('leg-wound', {
      multiplies: { speed: 0.7, dodgeDistance: 0.7 },
      wound: true,
      bandage: true,
    }),
    effect('arm-wound', { multiplies: { windup: 1.25 }, wound: true }),
    effect('head-wound', { multiplies: { sightCone: 0.6, sightRange: 0.7 }, wound: true }),
    effect('hold-ground', { multiplies: { stagger: 0 }, lasts: 4, canDodge: false }),
    effect('hobbled', { multiplies: { speed: 0.5, sightRange: 0.5 }, lasts: 2 }),
    effect('steadied', { multiplies: { speed: 1.5 }, lasts: 1 }),
  ].map((made) => [made.id, made]),
);

export const WITH_EFFECTS: SimRules = { ...RULES, effects: EFFECTS };

/** A skill that gives these effects. */
export function giving(skill: Skill, ...gives: Skill['gives']): Skill {
  return { ...skill, gives };
}

/** A use of one's own that gives hold ground when its windup of 12 ticks ends. */
export const HOLD: Skill = giving(
  {
    ...STAB,
    id: 'hold-ground',
    aim: { kind: 'self' },
    windup: 0.2,
    damage: 0,
    stagger: 0,
    harm: 'none',
  },
  { effect: 'hold-ground', on: 'use' },
);

/** A strike that hits everything about its user's front and gives each of these effects. */
export function gives(...effects: string[]): Skill {
  return giving(STAB, ...effects.map((id) => ({ effect: id, on: 'hit' as const })));
}

export function fight(characters: readonly Placed[], rules: SimRules = WITH_EFFECTS): Sim {
  const sim = createSim({
    seed: 1,
    world: open,
    lights: [],
    rules,
    characters: characters.map(placed),
  });
  step(sim);
  return sim;
}

/** A Warrior at the origin facing +x and a goblin ahead of it, facing back. */
export function pair(
  warrior: Placed = {},
  goblin: Placed = {},
  distance = 1.5,
  rules: SimRules = WITH_EFFECTS,
): Sim {
  return fight(
    [
      { skills: [CLEAVE], ...warrior },
      { stats: GOBLIN, x: distance, facing: 180, ...goblin },
    ],
    rules,
  );
}

export const tough = (stats: Character, overrides: Partial<Character>): Character => ({
  ...stats,
  ...overrides,
});

export { CLEAVE, GOBLIN, STAB, WARRIOR };

export const running = (sim: Sim) => sim as RunningSim;

/** What content states of a character, and what it is now. */
export const numbersOf = (sim: Sim, id: number) => {
  const character = running(sim).characters[id];
  if (!character) throw new Error(`There is no character ${String(id)}`);
  return character;
};
