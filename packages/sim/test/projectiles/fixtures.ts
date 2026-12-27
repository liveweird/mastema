// An archer, its bow and its arrows, as content/ has them, and short ways to set up a shot.
import type { Ammunition, Character, Skill } from '@mastema/contracts';

import { createSim, type IWorldQuery, type Sim, type SimRules, step } from '../../src';
import type { Arrow } from '../../src/projectiles';
import type { RunningSim } from '../../src/sim';
import { CLEAVE, GOBLIN, open } from '../fixtures';
import { placed, type Placed, STAB } from '../combat/fixtures';
import { WITH_EFFECTS } from '../effects/fixtures';

export const ARROW: Ammunition = {
  id: 'arrow',
  name: 'Arrow',
  speed: 22,
  range: 18,
  damage: 12,
  harm: 'pierce',
  guardCost: 8,
  stagger: 0.15,
  survives: { body: 0.5, stone: 0.25 },
  gives: [{ effect: 'leg-wound', on: 'critical' }],
};

/**
 * The goblin's shot, which poisons, but flies exactly where it is aimed. The arrow leaves on tick 54
 * after the start.
 */
export const SHOT: Skill = {
  ...CLEAVE,
  id: 'goblin-shot',
  name: 'Shot',
  aim: { kind: 'line', length: 16, scatter: 0 },
  windup: 0.9,
  active: 0.05,
  recovery: 0.5,
  energy: 10,
  damage: 0,
  guardCost: 0,
  stagger: 0,
  cooldown: 1.5,
  walkShare: 0,
  harm: 'none',
  needsHand: true,
  ammunition: 'arrow',
  gives: [{ effect: 'poison', on: 'hit' }],
};

/** The same with the scatter that content gives it. */
export const SCATTERED: Skill = { ...SHOT, aim: { kind: 'line', length: 16, scatter: 2.5 } };

/** Two shots of one bow: a light one, and a hard one that costs more and waits to be used again. */
export const QUICK: Skill = { ...SHOT, id: 'quick-shot', damage: 4, harm: 'pierce' };
export const AIMED: Skill = {
  ...SHOT,
  id: 'aimed-shot',
  damage: 26,
  harm: 'pierce',
  energy: 25,
  cooldown: 3,
};

export const ARCHER: Character = {
  ...GOBLIN,
  id: 'goblin-archer',
  health: 45,
  shield: false,
  supplies: { arrows: 12, bandages: 0 },
};

export function rulesWith(overrides: Partial<Ammunition> = {}): SimRules {
  return { ...WITH_EFFECTS, ammunition: { arrow: { ...ARROW, ...overrides } } };
}
/** The rules with that arrow. */
export const ARCHERY = rulesWith();

export const archer = (x: number, z = 0, rest: Placed = {}): Placed => ({
  stats: ARCHER,
  skills: [SHOT, STAB],
  x,
  z,
  facing: 180,
  ...rest,
});

/** These characters after the first tick. */
export function range(
  characters: readonly Placed[],
  {
    world = open,
    rules = ARCHERY,
    seed = 1,
  }: { world?: IWorldQuery; rules?: SimRules; seed?: number } = {},
): Sim {
  const sim = createSim({ seed, world, lights: [], rules, characters: characters.map(placed) });
  step(sim);
  return sim;
}

/** The arrows themselves, for a test to change. */
export const arrowsIn = (sim: Sim): readonly Arrow[] => (sim as RunningSim).arrows;
export const inState = (sim: Sim, state: Arrow['state']): Arrow[] =>
  arrowsIn(sim).filter((arrow) => arrow.state === state);
