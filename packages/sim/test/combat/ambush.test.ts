// A blow on one who has not been alerted to its striker: the factor `ambush` of its skill, judged by
// the stage that the struck held before the blow.
import type { Character, Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { awareness, type Sim, type Stage, step } from '../../src';
import type { RunningSim } from '../../src/sim';
import { archer, ARCHER, range, rulesWith, SHOT } from '../projectiles/fixtures';
import {
  aim,
  CLEAVE,
  duel,
  fight,
  GOBLIN,
  guard,
  ofKind,
  placed,
  play,
  run,
  STAB,
  use,
  WARRIOR,
} from './fixtures';

/** The Rogue's Backstab of docs/milestones/m5.md. Asked for on tick 2, it lands on tick 20. */
const BACKSTAB: Skill = {
  ...CLEAVE,
  id: 'backstab',
  name: 'Backstab',
  aim: { kind: 'target', reach: 1.5, arc: 60 },
  windup: 0.3,
  recovery: 0.5,
  energy: 30,
  damage: 24,
  ambush: 2.5,
  stagger: 0.4,
  harm: 'pierce',
};

/** It neither sees nor hears, so nothing but a hit changes what it holds of anybody. */
const numb = (stats: Character): Character => ({
  ...stats,
  health: 999,
  hearing: 0,
  sight: { cone: 0, lit: 0, dark: 0, around: 0, flame: 0, readsLate: 0 },
});

/** Writes the stage of one towards another, as the senses would have left it on the tick before. */
function hold(sim: Sim, observer: number, other: number, stage: Stage): void {
  const known = (sim as RunningSim).senses[observer]?.now[other];
  if (!known) throw new Error('There is no such record');
  known.stage = stage;
}

/**
 * A Backstab on one who holds `stage` of its striker as it lands, and who faces `degrees` away from
 * facing him: the health it takes, and whether the ambush counted.
 */
function backstab(stage: Stage, degrees = 0, skill = BACKSTAB) {
  const sim = duel(1.2, { skills: [skill] }, { stats: numb(GOBLIN), facing: 180 + degrees });
  run(sim, 18, use(0, skill));
  hold(sim, 1, 0, stage);
  const [hit] = ofKind(run(sim, 1), 'hit');
  return [hit?.damage, hit?.ambush];
}

describe('a blow on one who has not been alerted', () => {
  it.each<[Stage, number, boolean]>([
    ['unaware', 60, true],
    ['suspicious', 60, true],
    ['searching', 60, true],
    ['gaveUp', 60, true],
    ['alerted', 24, false],
  ])('on one who is %s takes %s', (stage, damage, ambush) => {
    expect(backstab(stage)).toEqual([damage, ambush]);
  });

  it.each<[string, Stage, number, number]>([
    ['from the front, not alerted', 'unaware', 0, 60],
    ['from behind, not alerted', 'unaware', 180, 90],
    ['from behind, alerted', 'alerted', 180, 36],
    ['from the front, alerted', 'alerted', 0, 24],
  ])('%s', (_what, stage, degrees, damage) => {
    expect(backstab(stage, degrees)[0]).toBe(damage);
  });

  it('counts for nothing with a factor of 1', () => {
    expect(backstab('unaware', 0, { ...BACKSTAB, ambush: 1 })).toEqual([24, false]);
  });

  it('can still be blocked from the front, at the same cost', () => {
    const sim = duel(1.2, { skills: [BACKSTAB] }, { stats: numb(GOBLIN), facing: 180 });

    const events = play(sim, 30, { 2: [guard(1), use(0, BACKSTAB)] });

    expect(ofKind(events, 'hit')).toEqual([]);
    expect(ofKind(events, 'blocked')).toMatchObject([{ energy: 30 }]);
  });

  it('goes by the senses of one who has them', () => {
    // It has its back to him, and sees him all the same: he is within 2 m.
    const struckAfter = (ticks: number) => {
      const sim = duel(1.2, { skills: [BACKSTAB] }, { facing: 0, everySeconds: 60 });
      run(sim, ticks);
      const events = run(sim, 19, use(0, BACKSTAB));
      return ofKind(events, 'hit').map(({ damage, ambush }) => [damage, ambush]);
    };

    // It takes 30 ticks of sight to be alerted.
    expect(struckAfter(0)).toEqual([[60, true]]);
    expect(struckAfter(30)).toEqual([[36, false]]);
  });

  it('is judged before the hit alerts, which the next blow finds', () => {
    const second = { ...BACKSTAB, id: 'second' };
    const sim = duel(1.2, { skills: [BACKSTAB, second] }, { stats: numb(GOBLIN), facing: 180 });
    run(sim, 18, use(0, BACKSTAB));
    expect(awareness(sim, 1, 0).stage).toBe('unaware');

    step(sim);

    expect(awareness(sim, 1, 0).stage).toBe('alerted');
    expect(ofKind(sim.events, 'hit')).toMatchObject([{ damage: 60, ambush: true }]);
    // Free on tick 56, and so it lands on tick 74, within 90 ticks of the last contact.
    const events = play(sim, 80, { 56: [use(0, second)] });
    expect(ofKind(events, 'hit')).toMatchObject([{ tick: 74, damage: 24, ambush: false }]);
  });

  it('holds for the player who is struck as for anybody', () => {
    const stab = { ...STAB, ambush: 2 };
    const taken = (stage: Stage) => {
      const sim = duel(1.2, { stats: numb(WARRIOR) }, { skills: [stab] });
      run(sim, 24, use(1, stab));
      hold(sim, 0, 1, stage);
      return ofKind(run(sim, 1), 'hit').map(({ damage, ambush }) => [damage, ambush]);
    };

    expect(taken('unaware')).toEqual([[24, true]]);
    expect(taken('alerted')).toEqual([[12, false]]);
  });
});

describe('two blows on one tick', () => {
  /**
   * Two Warriors, one behind a numb goblin and one ahead of it, listed this way, both stab it. Gives
   * what each took, by who of the two it was: 0 is behind.
   */
  function both(listed: readonly number[], health: number, alertedTo: number | null) {
    const cast = [
      { skills: [BACKSTAB], x: -1.2 },
      { skills: [BACKSTAB], x: 1.2, facing: 180 },
    ];
    const sim = fight([
      placed({ stats: { ...numb(GOBLIN), health } }),
      ...listed.map((who) => placed(cast[who] ?? {})),
    ]);
    const idOf = (who: number) => listed.indexOf(who) + 1;
    step(sim);
    run(sim, 18, use(1, BACKSTAB), use(2, BACKSTAB));
    if (alertedTo !== null) hold(sim, 0, idOf(alertedTo), 'alerted');
    return ofKind(run(sim, 1), 'hit')
      .map(({ by, damage, ambush }) => [listed[by - 1], damage, ambush])
      .sort();
  }

  it.each<[string, number, number | null, [number, number, boolean][]]>([
    [
      'both count',
      999,
      null,
      [
        [0, 90, true],
        [1, 60, true],
      ],
    ],
    [
      'by where they stand one takes the last health',
      100,
      null,
      [
        [0, 90, true],
        [1, 10, true],
      ],
    ],
    [
      'it is alerted to the one behind alone',
      999,
      0,
      [
        [0, 36, false],
        [1, 60, true],
      ],
    ],
    [
      'it is alerted to the one ahead alone',
      999,
      1,
      [
        [0, 90, true],
        [1, 24, false],
      ],
    ],
  ])('of two strikers, listed both ways round: %s', (_what, health, alertedTo, due) => {
    expect(both([0, 1], health, alertedTo)).toEqual(due);
    expect(both([1, 0], health, alertedTo)).toEqual(due);
  });

  it('of one striker, an arrow and a blade, neither loses it to the other', () => {
    // So slow that it needs 58 ticks, and lands on tick 113 as the stab does that is asked on tick 89.
    const rules = rulesWith({ speed: 1.15 });
    const shot = { ...SHOT, ambush: 2 };
    const stab = { ...STAB, ambush: 3 };
    const sim = range([{ stats: numb(WARRIOR) }, archer(1.5, 0, { skills: [shot, stab] })], {
      rules,
    });

    const events = play(sim, 120, { 2: [aim(1, 0, 0), use(1, shot)], 89: [use(1, stab)] });

    expect(
      ofKind(events, 'hit')
        .map(({ tick, skill, damage, ambush }) => [tick, skill, damage, ambush])
        .sort(),
    ).toEqual([
      [113, 'goblin-shot', 24, true],
      [113, 'goblin-stab', 36, true],
    ]);
  });
});

describe('an arrow', () => {
  const AMBUSH_SHOT: Skill = { ...SHOT, id: 'ambush-shot', ambush: 2 };
  /** Asked for on tick 2 it leaves on tick 56, and from 10 m it arrives on tick 82. */
  const ARRIVES = 82;

  /** A shot at a numb Warrior who holds `stage` of the archer as it arrives. */
  function shotWith(skill: Skill, stage: Stage) {
    const skills = [SHOT, skill === SHOT ? AMBUSH_SHOT : skill];
    const sim = range([{ stats: numb(WARRIOR) }, archer(10, 0, { skills })]);
    play(sim, ARRIVES - 1, { 2: [aim(1, 0, 0), use(1, skill)] });
    hold(sim, 0, 1, stage);
    return ofKind(run(sim, 1), 'hit').map(({ damage, ambush }) => [damage, ambush]);
  }

  it('takes the factor of the skill that loosed it', () => {
    expect(shotWith(AMBUSH_SHOT, 'unaware')).toEqual([[24, true]]);
    expect(shotWith(AMBUSH_SHOT, 'alerted')).toEqual([[12, false]]);
    expect(shotWith(SHOT, 'unaware')).toEqual([[12, false]]);
  });

  it('counts it on what the skill and the arrow take, added', () => {
    const heavy: Skill = { ...AMBUSH_SHOT, damage: 26, harm: 'pierce' };

    expect(shotWith(heavy, 'unaware')).toEqual([[76, true]]);
    expect(shotWith(heavy, 'alerted')).toEqual([[38, false]]);
  });

  it('keeps it when its archer dies while it flies', () => {
    const sim = range([
      { stats: numb(WARRIOR) },
      archer(10, 0, { stats: { ...ARCHER, health: 1 }, skills: [AMBUSH_SHOT] }),
      // Behind the archer, out of the way of the arrow.
      { skills: [CLEAVE], x: 11.5, facing: 180 },
    ]);

    const events = play(sim, 90, { 2: [aim(1, 0, 0), use(1, AMBUSH_SHOT)], 40: [use(2, CLEAVE)] });

    expect(ofKind(events, 'died')).toMatchObject([{ character: 1, tick: 67 }]);
    expect(ofKind(events, 'hit').filter(({ character }) => character === 0)).toMatchObject([
      { tick: ARRIVES, damage: 24, ambush: true },
    ]);
  });
});
