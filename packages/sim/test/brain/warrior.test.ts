// The Warrior with a brain, as the bot is. His skills ask more of it than a goblin's: one that
// interrupts, and one so slow that only a long stagger gives it time.
import type { Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { type Option, secondsToTicks, type SimEvent } from '../../src';
import { BASH, CLEAVE, GOBLIN, LUNGE, RULES, SMASH, STAB, WARRIOR } from '../combat/fixtures';
import type { RunningCharacter } from '../../src/characters';
import { stagger } from '../../src/combat/actions';
import type { RunningSim } from '../../src/sim';
import { decisionOf, givenTo, meeting, only, personalityOf, runFor } from './scenes';

type Told = SimEvent & { readonly tick: number };

/** The goblin uses one skill on him from `x` m away, once he knows of it. He begins at tick 0. */
function struckAt(
  skill: string,
  x: number,
  seed: number,
  overrides: Parameters<typeof personalityOf>[0],
  {
    then = [],
    hardest = SMASH,
  }: {
    /** What the goblin does after it began. */
    readonly then?: readonly { at: number; kind: 'guard'; up: boolean }[];
    readonly hardest?: Skill;
  } = {},
) {
  const {
    sim,
    goblin: bot,
    warrior: foe,
  } = meeting({
    seed,
    personality: personalityOf({
      reaction: 0.28,
      lapses: 0,
      timingError: 0,
      keepDistance: x,
      ...overrides,
    }),
    goblin: { stats: { ...WARRIOR, side: 'greenskins' }, skills: [CLEAVE, BASH, hardest] },
    warrior: { stats: { ...GOBLIN, side: 'adventurers' }, skills: [STAB, LUNGE], x },
  });
  const events: Told[] = [];
  const chosen: { tick: number; option: Option | 'none'; why: string }[] = [];
  // His skills are not ready, so he begins nothing of his own before he could know of the blow.
  const his = (sim as RunningSim).combat[bot];
  if (!his) throw new Error('He is not there');
  his.readyAt.fill(Infinity);
  while (decisionOf(sim, bot).stage !== 'alerted') runFor(sim, 1);
  const start = sim.tick + 1;
  runFor(
    sim,
    150,
    (tick) => [
      ...(tick === start ? givenTo(foe, [{ kind: 'use', skill }]) : []),
      ...then.filter(({ at }) => tick === start + at).flatMap((order) => givenTo(foe, [order])),
    ],
    () => {
      if (sim.tick === start + 16) his.readyAt.fill(0);
      for (const event of sim.events) events.push({ ...event, tick: sim.tick - start });
      const { option, why } = decisionOf(sim, bot);
      chosen.push({ tick: sim.tick - start, option, why });
    },
  );
  return { events, chosen, bot, foe };
}

const told = (events: readonly Told[], kind: SimEvent['kind'], by?: string) =>
  events.find((event) => event.kind === kind && (!by || ('skill' in event && event.skill === by)));

describe('Shield Bash', () => {
  const strikes = secondsToTicks(LUNGE.windup);

  it('interrupts a Lunge that is already committed', () => {
    // From too near to walk out of its reach.
    const { events, foe } = struckAt(LUNGE.id, 1.5, 1, { weights: only('interrupt') });

    const committed = told(events, 'committed', LUNGE.id);
    const bash = told(events, 'hit', BASH.id);
    expect(bash).toMatchObject({ character: foe });
    expect(bash?.tick).toBeGreaterThan(committed?.tick ?? NaN);
    expect(bash?.tick).toBeLessThan(strikes);
    expect(told(events, 'hit', LUNGE.id)).toBeUndefined();
  });

  it('is what he chooses then, among all he could do', () => {
    let interrupted = 0;
    for (let seed = 1; seed <= 20; seed += 1) {
      const { events, chosen } = struckAt(LUNGE.id, 1.5, seed, {
        // He has nothing else in hand when the blow shows.
        weights: { attack: 0, heavyAttack: 0, feint: 0 },
      });
      if (told(events, 'hit', BASH.id) && !told(events, 'hit', LUNGE.id)) interrupted += 1;
      expect(chosen.some(({ why }) => why === 'it can stop their blow')).toBe(true);
    }
    expect(interrupted).toBe(20);
  });
});

describe('after a parry', () => {
  // These rules give a broken guard a shorter stagger than a parry, and that is what he counts on. So
  // his Smash is a little quicker here, or it would never fit.
  const reaction = 0.28;
  const smash = { ...SMASH, windup: 0.6 };
  const parries = {
    reaction,
    parryShare: 1,
    weights: { ...only('block', 'heavyAttack', 'attack') },
  };

  it('he holds his guard until he sees what became of it, and then strikes his hardest blow', () => {
    for (let seed = 1; seed <= 10; seed += 1) {
      const { events, chosen, bot, foe } = struckAt(STAB.id, 1.5, seed, parries, {
        hardest: smash,
      });

      const parried = told(events, 'parried');
      expect(parried).toMatchObject({ character: bot });
      const his = events.find((event) => event.kind === 'skillStarted' && event.skill !== STAB.id);
      expect(his).toMatchObject({ skill: SMASH.id });
      // One reaction after it, and no sooner.
      expect(chosen.find(({ option }) => option === 'heavyAttack')).toEqual({
        tick: (parried?.tick ?? NaN) + secondsToTicks(reaction),
        option: 'heavyAttack',
        why: 'the enemy staggers',
      });
      expect(told(events, 'hit', SMASH.id)).toMatchObject({ character: foe, damage: SMASH.damage });
    }
  });

  it('he goes on when there was nothing to parry', () => {
    // The goblin drops its Stab.
    const { chosen } = struckAt(
      STAB.id,
      1.5,
      1,
      { parryShare: 1, weights: only('block', 'circle') },
      { then: [{ at: 8, kind: 'guard', up: true }] },
    );

    expect(chosen.some(({ option }) => option === 'block')).toBe(true);
    expect(chosen.at(-1)?.option).toBe('circle');
  });
});

it('chooses at once when the enemy begins to stagger, one reaction later', () => {
  // Otherwise it would score only every 2 seconds.
  const personality = personalityOf({ decideEvery: 2, weights: only('circle', 'approach') });
  const { sim, goblin, warrior } = meeting({ personality, warrior: { x: 3 } });
  runFor(sim, 60);
  const foe = sim.characters[warrior] as RunningCharacter;
  stagger(sim as RunningSim, foe, RULES, 72, goblin);
  // It is written down at the end of the next tick.
  const seen = sim.tick + 1;

  runFor(sim, 12);
  expect(decisionOf(sim, goblin).chosenAt).toBeLessThan(seen);
  runFor(sim, 1);
  expect(decisionOf(sim, goblin).chosenAt).toBe(seen + 12);
  // Once is enough: it is no reason to think on every tick.
  runFor(sim, 20);
  expect(decisionOf(sim, goblin).chosenAt).toBe(seen + 12);
});

it('strikes a staggered enemy with any skill, though it is resting', () => {
  // It has been tired, and has not yet won back enough to stop resting.
  const personality = personalityOf({ keepDistance: 1.8, weights: only('attack', 'circle') });
  const { sim, goblin, warrior } = meeting({ personality, warrior: { x: 1.8 } });
  const its = (sim as RunningSim).combat[goblin];
  if (!its) throw new Error('It is not there');
  its.energy = 10;
  runFor(sim, 50);
  its.energy = 45;
  runFor(sim, 14);
  expect(decisionOf(sim, goblin).resting).toBe(true);
  expect(decisionOf(sim, goblin).option).toBe('circle');

  stagger(sim as RunningSim, sim.characters[warrior] as RunningCharacter, RULES, 72, goblin);
  runFor(sim, 13);

  expect(decisionOf(sim, goblin)).toMatchObject({ option: 'attack', why: 'the enemy staggers' });
});

describe('caught in a windup of his own', () => {
  // He has begun a Cleave just before the Stab shows, 7 ticks before it lands. To raise the guard is
  // then a feint, whose recovery takes 9.
  const caught = (...answers: readonly Option[]) => {
    const {
      sim,
      goblin: bot,
      warrior: foe,
    } = meeting({
      personality: personalityOf({
        reaction: 0.28,
        lapses: 0,
        timingError: 0,
        keepDistance: 1.5,
        weights: only(...answers),
      }),
      goblin: { stats: { ...WARRIOR, side: 'greenskins' }, skills: [CLEAVE, BASH, SMASH] },
      warrior: { stats: { ...GOBLIN, side: 'adventurers' }, skills: [STAB, LUNGE], x: 1.5 },
    });
    while (decisionOf(sim, bot).stage !== 'alerted') runFor(sim, 1);
    const start = sim.tick + 1;
    const events: Told[] = [];
    runFor(
      sim,
      60,
      (tick) => [
        ...(tick === start ? givenTo(foe, [{ kind: 'use', skill: STAB.id }]) : []),
        ...(tick === start + 10 ? givenTo(bot, [{ kind: 'use', skill: CLEAVE.id }]) : []),
      ],
      () => {
        for (const event of sim.events) events.push({ ...event, tick: sim.tick - start });
      },
    );
    return { events, scores: decisionOf(sim, bot).scores };
  };

  it('he dodges, for his guard would come too late', () => {
    const { events } = caught('block', 'dodge');

    expect(told(events, 'dodged')).toMatchObject({ character: 1 });
    expect(told(events, 'feinted')).toBeUndefined();
    expect(told(events, 'hit', STAB.id)).toBeUndefined();
  });

  it('he goes through with it when a guard is all he has', () => {
    const { events } = caught('block');

    expect(told(events, 'feinted')).toBeUndefined();
  });
});
