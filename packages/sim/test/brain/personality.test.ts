// Every key of a personality changes how its brain fights. `reaction` has its test with the proofs,
// `timingError` and `lapses` with the answers.
import { describe, expect, it } from 'vitest';

import { OPTIONS } from '../../src/brain/mind';
import type { RunningSim } from '../../src/sim';
import { BASH, GOBLIN_SKILLS } from '../combat/fixtures';
import { hide, type Player, type Record, rush, spars, watch } from './fights';
import { decisionOf, meeting, personalityOf, runFor, type Setting } from './scenes';

/** A goblin that can do all there is, against three kinds of player. */
const ABLE: Setting = { goblin: { skills: [...GOBLIN_SKILLS, BASH] } };
const PLAYERS: readonly Player[] = [watch, hide, rush];

const fights = (setting: Setting): Record[] =>
  PLAYERS.flatMap((player) => spars(8, player, 1800, { ...ABLE, ...setting }));

const choicesOf = (records: readonly Record[]) => records.flatMap(({ choices }) => choices);

describe('a weight', () => {
  const usual = fights({});

  // Seeing to oneself has its test in care.test.ts, arrows have theirs in archer.test.ts, calls and
  // lights in roles.test.ts, and flight in morale.test.ts: this goblin has no use for any of them.
  const elsewhere = ['treat', 'buff', 'fetch', 'call', 'snuff', 'flee'];
  const fought = OPTIONS.filter((option) => !elsewhere.includes(option));

  it.each(fought)('of 0 rules out %s, which is chosen otherwise', (option) => {
    // This goblin hardly ever feints by itself, so it is asked of one that likes to.
    const otherwise =
      option === 'feint'
        ? fights({ personality: personalityOf({ weights: { feint: 2 } }) })
        : usual;
    const chosenOtherwise = choicesOf(otherwise).filter((choice) => choice.option === option);
    expect(chosenOtherwise.length).toBeGreaterThan(20);

    const without = choicesOf(fights({ personality: personalityOf({ weights: { [option]: 0 } }) }));

    // One that has nothing at all to choose circles.
    const chosen = without.filter((choice) => choice.option === option);
    expect(chosen.filter(({ best }) => best > 0)).toEqual([]);
  });

  it('multiplies the score', () => {
    const scoreOf = (weight: number) => {
      const { sim, goblin } = meeting({
        personality: personalityOf({ weights: { circle: weight } }),
      });
      runFor(sim, 45);
      return decisionOf(sim, goblin).scores.circle.score;
    };

    expect(scoreOf(1)).toBeGreaterThan(0);
    expect(scoreOf(3)).toBeCloseTo(3 * scoreOf(1), 12);
  });
});

it('decideEvery sets how often it scores', () => {
  const calm = { attack: 0, heavyAttack: 0, feint: 0 };
  const every = (decideEvery: number) =>
    choicesOf(spars(1, watch, 900, { personality: personalityOf({ decideEvery, weights: calm }) }));

  const often = every(0.2);
  const seldom = every(1);

  expect(often[5]?.tick).toBe((often[4]?.tick ?? NaN) + 12);
  expect(seldom[5]?.tick).toBe((seldom[4]?.tick ?? NaN) + 60);
});

it('randomness sets how far below the best it may choose', () => {
  const shares = (randomness: number) =>
    choicesOf(fights({ personality: personalityOf({ randomness }) }))
      .filter(({ best }) => best > 0)
      .map(({ score, best }) => score / best);

  expect(Math.min(...shares(0))).toBe(1);
  const some = Math.min(...shares(0.15));
  expect(some).toBeLessThan(1);
  expect(some).toBeGreaterThanOrEqual(0.85 - 1e-12);
  expect(Math.min(...shares(0.5))).toBeLessThan(0.8);
});

it('parryShare sets how many blocks it times as a parry', () => {
  // It never attacks, for one who drops a windup to raise the guard can only block.
  const weights = { dodge: 0, retreat: 0, attack: 0, heavyAttack: 0, feint: 0 };
  const answers = (parryShare: number) => {
    const kinds = { block: 0, parry: 0 };
    for (let seed = 1; seed <= 12; seed += 1) {
      const { sim, goblin, warrior } = meeting({
        seed,
        personality: personalityOf({ parryShare, weights }),
      });
      let at = 0;
      runFor(
        sim,
        900,
        () => rush(sim, warrior, goblin),
        () => {
          // With all its energy, so that it parries only because it wants to.
          const fighter = (sim as RunningSim).combat[goblin];
          if (fighter) fighter.energy = 70;
          const { chosenAt, answer } = decisionOf(sim, goblin);
          if (chosenAt === at) return;
          at = chosenAt;
          if (answer.kind === 'block' || answer.kind === 'parry') kinds[answer.kind] += 1;
        },
      );
    }
    return kinds.parry / (kinds.parry + kinds.block);
  };

  expect(answers(0)).toBe(0);
  expect(answers(0.2)).toBeGreaterThan(0);
  expect(answers(0.2)).toBeLessThan(0.4);
  // A guard that has only just come down cannot parry, whatever it wants.
  expect(answers(1)).toBeGreaterThan(0.8);
});

describe('courage', () => {
  /** What speaks for backing away, to one of this courage with this much of its 60 health. */
  const retreat = (courage: number, health: number) => {
    const { sim, goblin } = meeting({ personality: personalityOf({ courage }), warrior: { x: 3 } });
    const fighter = (sim as RunningSim).combat[goblin];
    if (fighter) fighter.health = health;
    runFor(sim, 45);
    return decisionOf(sim, goblin).scores.retreat;
  };

  it('is higher in the braver: one needs less health to stand', () => {
    expect(retreat(0, 30).score).toBeGreaterThan(0.1);
    expect(retreat(0.4, 30).score).toBeLessThan(0.05);
    expect(retreat(0.4, 10).score).toBeGreaterThan(0.2);
    expect(retreat(0.4, 10).why).toBe('it fears for its life');
    expect(retreat(0.85, 10).score).toBeLessThan(0.05);
    expect(retreat(1, 1).score).toBeLessThan(0.05);
  });

  // The goblin and the bot were tuned to it: their fights must not change.
  it('at 0.4 is the share of its health below which it backs away, as it was', () => {
    // 0.4 of 60 is 24.
    expect(retreat(0.4, 23).score).toBeGreaterThan(0);
    expect(retreat(0.4, 24).score).toBe(0);
    expect(retreat(0.4, 25).score).toBe(0);
  });
});

it('keepDistance sets how far away it stays', () => {
  const calm = { attack: 0, heavyAttack: 0, feint: 0 };
  const stays = (keepDistance: number) => {
    const [record] = spars(1, watch, 900, {
      personality: personalityOf({ keepDistance, weights: calm }),
    });
    const later = record?.distances.slice(300) ?? [];
    return later.reduce((sum, distance) => sum + distance, 0) / later.length;
  };

  expect(stays(2)).toBeCloseTo(2, 0);
  expect(Math.abs(stays(2) - 2)).toBeLessThan(0.35);
  expect(Math.abs(stays(4) - 4)).toBeLessThan(0.35);
});
