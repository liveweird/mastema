// The numbers of a shot: what its skill states and what its ammunition states, added, and the scatter
// of its skill.
import type { Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { secondsToTicks, type Sim } from '../../src';
import {
  aim,
  energy,
  guard,
  ofKind,
  type Placed,
  play,
  run,
  STAB,
  use,
  WARRIOR,
} from '../combat/fixtures';
import { running } from '../effects/fixtures';
import { archer, ARROW, arrowsIn, range, rulesWith, SHOT } from './fixtures';

/** A shot with numbers of its own beside those of its arrow. */
const HEAVY: Skill = {
  ...SHOT,
  id: 'heavy-shot',
  damage: 26,
  harm: 'pierce',
  guardCost: 20,
  stagger: 0.5,
  gives: [
    { effect: 'hobbled', on: 'hit' },
    { effect: 'steadied', on: 'critical' },
    { effect: 'hold-ground', on: 'use' },
  ],
};

const STURDY = { ...WARRIOR, health: 10_000 };

/** A sturdy Warrior at the origin and an archer 6 m ahead of him who has this shot. */
const against = (target: Placed = {}, skill: Skill = HEAVY): Sim =>
  range([{ stats: STURDY, ...target }, archer(6, 0, { skills: [skill, STAB] })]);

/** The shot of the archer, asked for on tick 2. */
const loose = (sim: Sim, skill: Skill = HEAVY) => run(sim, 120, aim(1, 0, 0), use(1, skill));

const afflicted = (events: ReturnType<typeof loose>, character: number): string[] =>
  ofKind(events, 'afflicted')
    .filter((event) => event.character === character)
    .map(({ effect }) => effect);

describe('the blow of an arrow', () => {
  it('takes the damage and the stagger of its skill and of its ammunition', () => {
    const events = loose(against());

    expect(ofKind(events, 'hit')).toMatchObject([{ damage: 38, skill: 'heavy-shot' }]);
    expect(ofKind(events, 'staggered')).toMatchObject([
      { character: 0, ticks: secondsToTicks(0.65) },
    ]);
  });

  it('costs a guard what both cost', () => {
    const sim = against();

    const events = play(sim, 100, { 2: [aim(1, 0, 0), use(1, HEAVY)], 20: [guard(0)] });

    expect(ofKind(events, 'blocked')).toMatchObject([{ character: 0, energy: 28 }]);
    expect(energy(sim, 0)).toBeGreaterThan(0);
  });

  it('gives what both give, what the skill gives first', () => {
    const sim = against();

    const events = loose(sim);

    expect(afflicted(events, 0)).toEqual(['hobbled']);
    // What it gives on use is its archer's, and nobody else's.
    expect(afflicted(events, 1)).toEqual(['hold-ground']);
  });

  it('is critical for both', () => {
    const events = loose(against({ facing: 180 }));

    expect(ofKind(events, 'hit')).toMatchObject([{ rear: true, damage: 57 }]);
    expect(afflicted(events, 0)).toEqual(['hobbled', 'steadied', 'leg-wound']);
  });

  it('is all of the kind of harm of the ammunition', () => {
    const tough = { ...STURDY, resists: { slash: 2, pierce: 0.5, blunt: 1 } };

    const events = loose(against({ stats: tough }, { ...HEAVY, harm: 'slash' }));

    expect(ofKind(events, 'hit')).toMatchObject([{ damage: 19 }]);
  });

  it('of a skill with no numbers is that of its ammunition', () => {
    const events = loose(against({}, SHOT), SHOT);

    expect(ofKind(events, 'hit')).toMatchObject([{ damage: ARROW.damage }]);
    expect(ofKind(events, 'staggered')).toMatchObject([{ ticks: secondsToTicks(ARROW.stagger) }]);
  });
});

/** A shot that scatters so many degrees to either side. */
const scattering = (scatter: number): Skill => ({
  ...SHOT,
  aim: { kind: 'line', length: 16, scatter },
});

/** A shot along -x with nobody on its way: how far off it flew, in degrees, and the run. */
function flown(scatter: number, seed: number): { off: number; sim: Sim } {
  const skill = scattering(scatter);
  const sim = range([archer(6, 0, { skills: [skill, STAB] })], { seed, rules: rulesWith() });
  run(sim, 60, aim(0, -10, 0), use(0, skill));
  const { way } = arrowsIn(sim).find(({ state }) => state !== 'quiver') ?? {};
  if (!way) throw new Error('No arrow has left');
  return { off: (Math.atan2(way.z, -way.x) * 180) / Math.PI, sim };
}

describe('the scatter of a shot', () => {
  const SEEDS = Array.from({ length: 20 }, (_, index) => index + 1);

  it('is none for a skill that states 0: the arrow flies straight', () => {
    for (const seed of SEEDS) expect(flown(0, seed).off).toBeCloseTo(0, 9);
  });

  it('is that of its skill, to either side', () => {
    const offs = SEEDS.map((seed) => flown(30, seed).off);

    expect(Math.max(...offs)).toBeGreaterThan(5);
    expect(Math.min(...offs)).toBeLessThan(-5);
    expect(Math.max(...offs.map(Math.abs))).toBeLessThanOrEqual(30);
  });

  // The order of the draws is part of the rules.
  it('takes one draw from the chance of the rules, whatever it is', () => {
    const state = (sim: Sim) => running(sim).chance.state();
    const before = state(range([archer(6)], { seed: 7 }));

    expect(state(flown(0, 7).sim)).toBe(state(flown(30, 7).sim));
    expect(state(flown(0, 7).sim)).not.toBe(before);
  });
});
