// A brain does what it planned. A guard raised by a new press parries for its first ticks, so one
// that means only to block has to raise it before that, or do something else.
import { describe, expect, it } from 'vitest';

import { secondsToTicks } from '../../src';
import type { RunningSim } from '../../src/sim';
import { BASH, CLEAVE, GOBLIN, LUNGE, RULES, SMASH, STAB, WARRIOR } from '../combat/fixtures';
import { poke, rush } from './fights';
import { decisionOf, givenTo, meeting, only, personalityOf, runFor, type Setting } from './scenes';

/** Roughly a person: slower than the goblin, and off by a little more. */
const PERSON = {
  reaction: 0.28,
  parryShare: 0.25,
  timingError: 0.06,
  lapses: 0.1,
  keepDistance: 2.6,
};
const HIM = { stats: { ...WARRIOR, side: 'greenskins' as const }, skills: [CLEAVE, BASH, SMASH] };
const IT = { stats: { ...GOBLIN, side: 'adventurers' as const }, skills: [STAB, LUNGE] };

/** What became of the blows that met the guard of the one that thinks, by what it had planned. */
function guarded(
  settings: Setting,
  foe: (sim: Parameters<typeof rush>[0], self: number, foe: number) => ReturnType<typeof rush>,
) {
  const met = { blocks: 0, parriedBlocks: 0, parries: 0 };
  for (let seed = 1; seed <= 60; seed += 1) {
    const { sim, goblin, warrior } = meeting({ ...settings, seed });
    let over = false;
    runFor(
      sim,
      1800,
      () => (over ? [] : foe(sim, warrior, goblin)),
      () => {
        for (const event of sim.events) {
          if (event.kind === 'ended') over = true;
          if (event.kind !== 'parried' && event.kind !== 'blocked' && event.kind !== 'guardBroken')
            continue;
          if (event.character !== goblin) continue;
          const planned = decisionOf(sim, goblin).answer.kind;
          if (planned === 'parry') met.parries += 1;
          if (planned !== 'block') continue;
          met.blocks += 1;
          if (event.kind === 'parried') met.parriedBlocks += 1;
        }
      },
    );
  }
  return met;
}

/** Stabs and Lunges at whoever is near. */
const goblinish: typeof rush = (sim, self, foe) => {
  const skill = sim.tick % 140 < 70 ? STAB.id : LUNGE.id;
  return rush(sim, self, foe).map((order) => (order.kind === 'use' ? { ...order, skill } : order));
};

describe('a planned block', () => {
  it.each([
    ['the goblin, before one who only Cleaves', {}, rush],
    ['the goblin, before one who Cleaves from behind his guard', {}, poke],
    [
      'a person, before Stabs and Lunges',
      { personality: personalityOf(PERSON), goblin: HIM, warrior: { ...IT, x: 5 } },
      goblinish,
    ],
  ])('hardly ever parries: %s', (_who, settings, foe) => {
    const { blocks, parriedBlocks, parries } = guarded(settings, foe);

    expect(blocks).toBeGreaterThan(20);
    expect(parriedBlocks / blocks).toBeLessThan(0.05);
    // It still parries when it means to.
    expect(parries).toBeGreaterThan(0);
  });
});

/** The scores of a goblin 1.8 m from a Warrior, `after` ticks into his blow, and its own body then. */
function before(
  skill: string,
  after: number,
  {
    parryShare = 0,
    energy = 70,
    rearms = false,
    reaction = 0.2,
    foe = {},
  }: {
    parryShare?: number;
    energy?: number;
    rearms?: boolean;
    reaction?: number;
    foe?: Setting['warrior'];
  } = {},
) {
  const { sim, goblin, warrior } = meeting({
    personality: personalityOf({
      reaction,
      lapses: 0,
      timingError: 0,
      parryShare,
      keepDistance: 1.8,
      weights: only('block', 'dodge'),
    }),
    warrior: { ...foe, x: 1.8 },
  });
  while (decisionOf(sim, goblin).stage !== 'alerted') runFor(sim, 1);
  const fighter = (sim as RunningSim).combat[goblin];
  if (!fighter) throw new Error('It does not fight');
  const start = sim.tick + 1;
  runFor(sim, after + 1, (tick) => {
    fighter.energy = energy;
    if (rearms) fighter.guard.armedAt = tick + 1000;
    return tick === start ? givenTo(warrior, [{ kind: 'use', skill }]) : [];
  });
  return decisionOf(sim, goblin);
}

describe('whether it can block', () => {
  const window = secondsToTicks(RULES.combat.parry.window);

  it('goes by the time that its parry window needs to pass', () => {
    // It sees the Cleave with 15 ticks to go, and the Shield Bash with 3.
    expect(before(CLEAVE.id, 12).scores.block.why).toBe('it can block the blow');
    expect(secondsToTicks(BASH.windup) - 12).toBeLessThan(window);
    expect(before(BASH.id, 12).scores.block).toEqual({
      score: 0,
      why: 'its guard would still parry',
    });
  });

  it('does not when its guard has only just come down, for then it opens no window', () => {
    expect(before(BASH.id, 12, { rearms: true }).scores.block.why).toBe('it can block the blow');
  });

  it('is out of the question for a slow one, unless it means to parry', () => {
    // At 0.28 s it sees a Cleave with 10 ticks to go.
    expect(before(CLEAVE.id, 17, { reaction: 0.28 })).toMatchObject({ option: 'dodge' });
    expect(before(CLEAVE.id, 17, { reaction: 0.28, parryShare: 1 })).toMatchObject({
      option: 'block',
      answer: { kind: 'parry' },
      scores: { block: { why: 'only a parry would help' } },
    });
  });

  it('parries a Stab as often as it means to, and dodges the others', () => {
    // At 0.28 s it sees a Stab with 7 ticks to go. It is fresh: it could pay for a dodge each time.
    const chosen = (parryShare: number) =>
      before(STAB.id, 17, { reaction: 0.28, parryShare, foe: IT }).option;

    expect(chosen(1)).toBe('block');
    expect(chosen(0)).toBe('dodge');
  });

  it('is no gift to one that is tired: it parries no more often than it does fresh', () => {
    const tired = { energy: 28 };
    expect(before(CLEAVE.id, 12, tired).scores.block).toEqual({
      score: 0,
      why: 'the blow would break its guard',
    });
    expect(before(CLEAVE.id, 12, { ...tired, parryShare: 1 }).scores.block).toMatchObject({
      why: 'only a parry would help',
    });
  });
});
