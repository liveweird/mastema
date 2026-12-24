// What a blow takes and whom it takes it from: criticals, kinds of harm, reckless skills and poise.
import type { Skill } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { effectsOf, type Sim, type SimRules } from '../../src';
import { RUNS } from '../fixtures';
import { aim, BASH, fighter, guard, health, ofKind, run, use } from '../combat/fixtures';
import {
  CLEAVE,
  fight,
  gives,
  giving,
  GOBLIN,
  HOLD,
  pair,
  running,
  STAB,
  tough,
  WARRIOR,
  WITH_EFFECTS,
} from './fixtures';

const STAGGERED_HARDER: SimRules = {
  ...WITH_EFFECTS,
  combat: { ...WITH_EFFECTS.combat, staggered: { damage: 2 } },
};

/** A strike that gives bleeding only when it is critical. */
const CUT: Skill = giving(STAB, { effect: 'bleeding', on: 'critical' });

/** Staggers the Warrior by hand, as a blow of a moment ago would have. */
function staggerWarrior(sim: Sim): void {
  const fighter = running(sim).combat[0];
  if (fighter) Object.assign(fighter, { action: 'stagger', until: 500 });
}

describe('a critical blow', () => {
  it('a blow from behind or on the staggered is critical, and no other', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 359 }), fc.boolean(), (facing, staggered) => {
        // The rear begins at 120 degrees from straight at the goblin: at the edge itself, either.
        fc.pre(facing !== 120 && facing !== 240);
        const sim = pair({ facing }, { skills: [CUT] }, 1.5, STAGGERED_HARDER);
        if (staggered) staggerWarrior(sim);

        const [hit] = ofKind(run(sim, 25, use(1, CUT)), 'hit');

        const rear = facing > 120 && facing < 240;
        expect(hit?.damage).toBe(CUT.damage * (rear ? 1.5 : 1) * (staggered ? 2 : 1));
        expect(effectsOf(sim, 0)).toHaveLength(rear || staggered ? 1 : 0);
      }),
      RUNS,
    );
  });
});

describe('a skill', () => {
  /** The goblin 1 strikes where the goblin 2 and the Warrior both are in its area. */
  const struck = (skill: Skill) => {
    const sim = fight([
      {},
      { stats: GOBLIN, skills: [skill], x: 1.5, facing: 180 },
      { stats: GOBLIN, x: 0.3, z: 0.9, facing: 0 },
    ]);
    const hits = ofKind(run(sim, 30, aim(1, 0, 0.4), use(1, skill)), 'hit');
    return hits.map(({ character }) => character).sort();
  };
  const WIDE: Skill = { ...STAB, aim: { kind: 'cone', reach: 2.5, arc: 180 } };

  it('a reckless skill harms friend and foe, any other only foes', () => {
    expect(struck(WIDE)).toEqual([0]);
    expect(struck({ ...WIDE, reckless: true })).toEqual([0, 2]);
  });

  it('never harms its own user, however reckless', () => {
    const pound: Skill = { ...STAB, reckless: true, aim: { kind: 'circle', radius: 2, range: 0 } };

    expect(struck(pound)).toEqual([0, 2]);
  });

  it('ends the fight once, though it fells one of its own side afterwards', () => {
    const sim = fight([
      { stats: tough(WARRIOR, { health: 1 }) },
      { stats: tough(GOBLIN, { health: 1 }), skills: [WIDE], x: 1.5, facing: 180 },
      { stats: GOBLIN, skills: [{ ...WIDE, reckless: true }], x: 1.5, z: 1.2, facing: 270 },
    ]);

    const events = [
      ...run(sim, 10, aim(1, 0, 0), aim(2, 1.5, 0), use(1, WIDE)),
      ...run(sim, 60, use(2, WIDE)),
    ];

    expect(ofKind(events, 'died').map(({ character }) => character)).toEqual([0, 1]);
    expect(ofKind(events, 'ended')).toMatchObject([{ winner: 'greenskins' }]);
  });

  it.each([
    [0.5, -0.5],
    [-0.5, 0.5],
  ])('fells by the blow of who stands first, whoever is listed first: z %d and %d', (a, b) => {
    const sim = fight([
      { skills: [WIDE], z: a },
      { skills: [WIDE], z: b },
      { stats: tough(GOBLIN, { health: 1 }), x: 1.2, facing: 180 },
    ]);

    const events = run(sim, 40, aim(0, 1.2, 0), aim(1, 1.2, 0), use(0, WIDE), use(1, WIDE));

    expect(ofKind(events, 'died')).toMatchObject([{ character: 2, by: a < b ? 0 : 1 }]);
  });

  it('gives an ally its effects too when it is reckless', () => {
    const sim = fight([
      { x: -3 },
      { stats: GOBLIN, skills: [{ ...gives('poison'), reckless: true }], x: 1.5, facing: 180 },
      { stats: GOBLIN, x: 0.3, facing: 0 },
    ]);

    run(sim, 30, use(1, STAB));

    expect(effectsOf(sim, 2)).toMatchObject([{ effect: 'poison' }]);
    expect(effectsOf(sim, 1)).toEqual([]);
  });
});

describe('a kind of harm', () => {
  const resists = { slash: 0.5, pierce: 0.8, blunt: 2 };

  it('resists scale a blow and never an effect', () => {
    const taken = (harm: Skill['harm']) => {
      const sim = pair(
        { stats: tough(WARRIOR, { resists }) },
        { skills: [{ ...gives('poison'), harm }] },
      );
      const events = run(sim, 120, use(1, STAB));
      return [ofKind(events, 'hit')[0]?.damage, ofKind(events, 'hurt')[0]?.damage];
    };

    expect(taken('slash')).toEqual([6, 1]);
    expect(taken('pierce')).toEqual([expect.closeTo(9.6, 9), 1]);
    expect(taken('blunt')).toEqual([24, 1]);
  });

  it('counts with a blow from behind', () => {
    const sim = pair(
      { stats: tough(WARRIOR, { resists }), facing: 180 },
      { skills: [{ ...STAB, harm: 'pierce' }] },
    );

    run(sim, 30, use(1, STAB));

    expect(health(sim)).toBeCloseTo(100 - STAB.damage * 0.8 * 1.5, 9);
  });
});

describe('poise', () => {
  const staggerOf = (factor: number, least: number, skill: Skill = CLEAVE) => {
    const stats = tough(GOBLIN, { poise: { factor, least }, health: 500 });
    const sim = pair({ skills: [skill] }, { stats });
    const events = run(sim, 80, aim(0, 1.5, 0), use(0, skill));
    return ofKind(events, 'staggered')[0]?.ticks ?? 0;
  };

  // `least` is held against the skill's own stagger, before the factor: a Cleave has 15 ticks.
  it('ignores a stagger shorter than the least, and shortens any other by the factor', () => {
    expect(staggerOf(1, 0)).toBe(15);
    expect(staggerOf(0.4, 0)).toBe(6);
    expect(staggerOf(0.4, 0.25)).toBe(6);
    expect(staggerOf(0.4, 0.3)).toBe(0);
    expect(staggerOf(2, 0.25)).toBe(30);
    expect(staggerOf(2, 0.3)).toBe(0);
  });

  it('lets the poise of a brute shrug off a Cleave and give way to a Shield Bash', () => {
    expect(staggerOf(0.4, 0.3, CLEAVE)).toBe(0);
    // 0.6 s times 0.4.
    expect(staggerOf(0.4, 0.3, BASH)).toBe(14);
  });

  it('is taken away from a blow by an effect that stops staggers', () => {
    const sim = pair({ skills: [HOLD] });
    run(sim, 60, use(0, HOLD));

    const events = run(sim, 30, use(1, STAB));

    expect(ofKind(events, 'hit')).toMatchObject([{ character: 0 }]);
    expect(ofKind(events, 'staggered')).toEqual([]);
  });

  it('poise never shortens the stagger of a parry', () => {
    const sim = pair({}, { stats: tough(GOBLIN, { poise: { factor: 0, least: 5 } }) });
    run(sim, 20, use(1, STAB));

    const events = run(sim, 10, guard(0));

    expect(ofKind(events, 'parried')).toHaveLength(1);
    expect(ofKind(events, 'staggered')).toMatchObject([{ character: 1, ticks: 72 }]);
    expect(fighter(sim, 1).action).toBe('stagger');
  });
});
