// Blows: what they take, what they stop, from where, and what happens when they cross.
import type { Skill } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { actionOf, attackOf, type Command, type IWorldQuery, type Sim, step } from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import { between as range, RUNS } from '../fixtures';
import { block } from '../walks';
import {
  aim,
  BASH,
  CLEAVE,
  duel,
  fight,
  fighter,
  GOBLIN,
  GOBLIN_SKILLS,
  guard,
  health,
  LUNGE,
  ofKind,
  placed,
  run,
  SMASH,
  STAB,
  use,
  WARRIOR,
  WARRIOR_SKILLS,
} from './fixtures';

const kinds = (sim: Sim, id: number) => actionOf(sim, id).kind;

/**
 * The goblin starts `theirs`; the Warrior starts `mine` so that it first hits `after` ticks into the
 * goblin's action. The goblin looks away, so that only the Warrior's blow lands.
 */
function meet(mine: Skill, theirs: Skill, after: number) {
  const goblin = { skills: [theirs], stats: { ...GOBLIN, health: 999 }, facing: 0 };
  const sim = duel(1.5, { skills: [mine] }, goblin);
  const windup = Math.round(mine.windup * 60);
  // Ticks from 2. The hit falls on tick `hitAt`, `after` ticks after the goblin's start.
  const hitAt = 2 + Math.max(windup, after);
  const events = [];
  for (let tick = 2; tick <= hitAt; tick += 1) {
    const commands: Command[] = [];
    if (tick === hitAt - windup) commands.push(use(0, mine));
    if (tick === hitAt - after) commands.push(use(1, theirs));
    step(sim, commands);
    events.push(...sim.events.map((event) => ({ ...event, tick: sim.tick })));
  }
  return {
    sim,
    staggered: ofKind(events, 'staggered').some(({ character }) => character === 1),
    hit: ofKind(events, 'hit').some(({ character }) => character === 1),
  };
}

describe('what a hit stops', () => {
  // A Cleave is committed 16 ticks in, can hit from 27, and recovers from 33.
  it.each<[string, number, boolean]>([
    ['as it starts', 0, true],
    ['on the last tick before commitment', 15, true],
    ['on the tick of commitment', 16, false],
    ['late in the windup', 26, false],
    ['in the last active tick', 32, false],
    ['on the first tick of recovery', 33, true],
    ['on the last tick of recovery', 56, true],
    ['when it is over', 57, true],
  ])('of a Cleave hit %s', (_when, after, stops) => {
    const met = meet(STABBING, CLEAVE, after);

    expect(met.hit).toBe(true);
    expect(met.staggered).toBe(stops);
    expect(health(met.sim, 1)).toBeLessThan(999);
  });

  it.each([0, 15, 16, 26, 32, 33, 56])(
    'of a Cleave, hit %s ticks in by a bash: always',
    (after) => {
      expect(meet(BASH, CLEAVE, after).staggered).toBe(true);
    },
  );

  it('a hit before commitment staggers, a hit after it does not, and an interrupting hit always does', async () => {
    // And none leaps: this goblin faces away, and would leap out of reach.
    const reach = (skill: Skill): Skill => ({
      ...skill,
      aim: { kind: 'cone', reach: 2, arc: 90 },
      leap: 0,
    });
    await fc.assert(
      fc.property(
        fc.constantFrom(CLEAVE, SMASH, STAB, LUNGE).map(reach),
        fc.constantFrom(STAB, CLEAVE, BASH).map(reach),
        fc.nat(150),
        (theirs, mine, after) => {
          // A circle goes where it is aimed; the goblin aims at nothing and strikes ahead.
          const met = meet(mine, theirs, after);
          const windup = Math.round(theirs.windup * 60);
          const commit = Math.round(windup * 0.6);
          const recovers = windup + Math.round(theirs.active * 60);
          const committed = after >= commit && after < recovers;

          expect(met.hit).toBe(true);
          expect(met.staggered).toBe(mine.interrupts || !committed);
          expect(kinds(met.sim, 1) === 'stagger').toBe(met.staggered);
        },
      ),
      { ...RUNS, numRuns: 400 },
    );
  });

  it('drops an uncommitted attack for nothing, and never gives back what was paid', () => {
    const early = meet(BASH, CLEAVE, 10).sim;
    const late = meet(BASH, CLEAVE, 20).sim;

    expect(fighter(early, 1)).toMatchObject({ energy: 70, action: 'stagger' });
    expect(fighter(late, 1)).toMatchObject({ energy: 55, action: 'stagger' });
    expect(ofKind(run(early, 200), 'hit')).toEqual([]);
    expect(ofKind(run(late, 200), 'hit')).toEqual([]);
  });

  it('drops a feint too', () => {
    const sim = duel(1.5, {}, { stats: { ...GOBLIN, health: 999 } });
    run(sim, 22, use(0, CLEAVE));
    run(sim, 1, use(1, STAB));
    run(sim, 3, guard(1));
    expect(kinds(sim, 1)).toBe('feint');

    run(sim, 2);

    expect(kinds(sim, 1)).toBe('stagger');
  });
});

/** A stab that the Warrior can use. */
const STABBING: Skill = { ...STAB, aim: { kind: 'cone', reach: 2, arc: 90 } };

describe('a stagger', () => {
  it('that comes again moves its end later and does not add', () => {
    const long = { ...BASH, id: 'long', stagger: 1 };
    const sim = duel(1.5, { skills: [long, CLEAVE] }, { stats: { ...GOBLIN, health: 999 } });

    // The bash hits on tick 17 and staggers for 60 ticks.
    run(sim, 16, use(0, long));
    expect(fighter(sim, 1)).toMatchObject({ action: 'stagger', since: 17, until: 78 });
    run(sim, 30);
    // A Cleave, free at tick 47, hits on tick 75, in the middle of that, and staggers for 15.
    run(sim, 28, use(0, CLEAVE));
    expect(fighter(sim, 1)).toMatchObject({ action: 'stagger', since: 17, until: 91 });
  });

  it('never ends sooner than the one it meets, nor than the recovery it breaks', () => {
    const sim = duel(1.5, {}, { stats: { ...GOBLIN, health: 999 } });
    // The lunge would be free on tick 2 + 36 + 6 + 36 = 80. It is cleaved on its first recovery tick.
    run(sim, 15, use(1, LUNGE));
    const events = run(sim, 28, use(0, CLEAVE));

    expect(ofKind(events, 'hit').map(({ tick, character }) => [tick, character])).toEqual([
      [38, 0],
      [44, 1],
    ]);
    expect(fighter(sim, 1)).toMatchObject({ action: 'stagger', until: 80 });
    expect(ofKind(events, 'staggered').at(-1)).toMatchObject({ character: 1, ticks: 35 });
  });
});

describe('a hit from behind', () => {
  /** The Warrior cleaves a goblin that faces `degrees` away from facing him. */
  const taken = (degrees: number) => {
    const sim = duel(1.5, {}, { facing: 180 + degrees });
    const [hit] = ofKind(run(sim, 30, use(0, CLEAVE)), 'hit');
    return [hit?.damage, hit?.rear];
  };

  it.each<[number, number, boolean]>([
    [0, 20, false],
    [90, 20, false],
    [119.9, 20, false],
    [120, 30, true],
    [-120, 30, true],
    [180, 30, true],
  ])('turned %s degrees away it takes %s', (degrees, damage, rear) => {
    expect(taken(degrees)).toEqual([damage, rear]);
  });

  it('is judged from where the attacker stands, also for a circle', () => {
    const sim = duel(1.5, {}, { facing: 0 });

    const [hit] = ofKind(run(sim, 60, use(0, SMASH), aim(0, 2.2, 0)), 'hit');

    expect(hit).toMatchObject({ damage: 60, rear: true });
  });
});

describe('a hit', () => {
  it('lands only on a body in the area', () => {
    for (const [distance, hits] of [
      [2.2 + 0.3 - 1e-6, 1],
      [2.2 + 0.3 + 1e-6, 0],
    ] as const) {
      const sim = duel(distance);

      expect(ofKind(run(sim, 60, use(0, CLEAVE)), 'hit')).toHaveLength(hits);
    }
  });

  it('does not pass a wall, but passes one that a body looks over', () => {
    for (const [top, hits] of [
      [3, 0],
      [1, 0],
      [0.5, 1],
    ] as const) {
      const world = new FakeWorld([block(0.7, 0.9, -2, 2, top)]);
      const sim = fight([placed({}), placed({ stats: GOBLIN, x: 1.6, facing: 180 })], world);
      step(sim);

      expect(ofKind(run(sim, 60, use(0, CLEAVE)), 'hit'), `top ${String(top)}`).toHaveLength(hits);
    }
  });

  it('lands on a body that comes into the area while it is active', () => {
    const sim = duel(2.2 + 0.3 + 0.09);

    run(sim, 27, use(0, CLEAVE));
    const events = run(sim, 6, { kind: 'move', character: 1, x: -1, z: 0, pace: 'walk' });

    expect(ofKind(events, 'hit').map(({ tick }) => tick)).toEqual([30]);
  });

  it('strikes every enemy in the area, once each, and nobody of its own side', () => {
    const sim = fight([
      placed({}),
      placed({ stats: GOBLIN, x: 1.5, z: 0.8 }),
      placed({ stats: GOBLIN, x: 1.5, z: -0.8 }),
      placed({ x: 1.5, z: 0 }),
    ]);
    step(sim);

    const events = run(sim, 100, use(0, CLEAVE));

    expect(ofKind(events, 'hit').map(({ character, tick }) => [character, tick])).toEqual([
      [1, 29],
      [2, 29],
    ]);
  });

  it.each([
    ['at oneself', { kind: 'self' as const }],
    ['along a line', { kind: 'line' as const, length: 16, scatter: 0 }],
  ])('of a skill aimed %s lands on nobody, for that aim has no rule yet', (_name, aimed) => {
    const skill: Skill = { ...STAB, id: 'aimless', aim: aimed };
    // As near as two bodies get.
    const sim = duel(0.71, { skills: [skill] });

    const events = run(sim, 1, use(0, skill));
    expect(attackOf(sim, 0)?.area).toMatchObject({ radius: 0, arc: 0 });
    events.push(...run(sim, 60));

    expect(ofKind(events, 'committed')).toHaveLength(1);
    expect(ofKind(events, 'hit')).toEqual([]);
  });

  it('is loud for both, on its tick', () => {
    const sim = duel(1.5);
    run(sim, 27, use(0, CLEAVE));

    step(sim);

    expect(sim.characters.map(({ noise }) => noise)).toEqual([20, 20]);
  });
});

it('leaves nothing behind for another fight when the world fails', () => {
  // How many more questions the world answers.
  let answers = Infinity;
  const world: IWorldQuery = {
    lineOfSight: () => {
      answers -= 1;
      if (answers < 0) throw new Error('The world is gone');
      return true;
    },
    sweep: () => false,
    ray: () => Infinity,
    ground: () => -Infinity,
  };
  // Two in reach: the first is found, and the question about the second fails.
  const goblins = [0.5, -0.5].map((z) => placed({ stats: GOBLIN, x: 1.4, z, facing: 180 }));
  const sim = fight([placed({}), ...goblins], world);
  step(sim);
  run(sim, 27, use(0, CLEAVE));
  answers = 1;
  expect(() => {
    step(sim);
  }).toThrow('The world is gone');

  const next = duel(1.5);
  step(next);

  expect(health(next, 1)).toBe(GOBLIN.health);
});

describe('two hits on one tick', () => {
  it('both land when two fighters strike each other', () => {
    const sim = duel(1.5, { skills: [STABBING] }, { skills: [STAB] });

    const events = run(sim, 25, use(0, STABBING), use(1, STAB));

    expect(ofKind(events, 'hit').map(({ character }) => character)).toEqual([1, 0]);
    expect([health(sim, 0), health(sim, 1)]).toEqual([88, 48]);
    // Both were committed: they trade, and neither is staggered.
    expect(ofKind(events, 'staggered')).toEqual([]);
  });

  it('take the later of their two staggers, whichever is listed first', () => {
    for (const skills of [
      [STABBING, { ...STABBING, id: 'long', stagger: 1 }],
      [{ ...STABBING, id: 'long', stagger: 1 }, STABBING],
    ]) {
      const [first, second] = skills as [Skill, Skill];
      const sim = fight([
        placed({ skills: [first], x: -1, facing: 0 }),
        placed({ stats: { ...GOBLIN, health: 999 }, facing: 90 }),
        placed({ skills: [second], x: 1, facing: 180 }),
      ]);
      step(sim);

      run(sim, 25, use(0, first), use(2, second));

      expect(fighter(sim, 1)).toMatchObject({ health: 999 - 24, action: 'stagger', until: 87 });
    }
  });

  it('can kill both, and then nobody has won', () => {
    const sim = duel(
      1.5,
      { skills: [STABBING], stats: { ...WARRIOR, health: 12 } },
      { skills: [STAB], stats: { ...GOBLIN, health: 12 } },
    );

    const events = run(sim, 25, use(0, STABBING), use(1, STAB));

    expect(sim.characters.map(({ dead }) => dead)).toEqual([true, true]);
    // The dead are counted by their ids, whoever struck first.
    expect(ofKind(events, 'died').map(({ character, by }) => [character, by])).toEqual([
      [0, 1],
      [1, 0],
    ]);
    expect(ofKind(events, 'ended')).toEqual([{ kind: 'ended', winner: null, tick: 26 }]);
  });

  it('take no more health than there is, and tell of one death', () => {
    const sim = fight([
      placed({ skills: [STABBING], x: -1 }),
      placed({ stats: { ...GOBLIN, health: 20 }, facing: 90 }),
      placed({ skills: [STABBING], x: 1, facing: 180 }),
    ]);
    step(sim);

    const events = run(sim, 25, use(0, STABBING), use(2, STABBING));

    expect(ofKind(events, 'hit').map(({ by, damage }) => [by, damage])).toEqual([
      [0, 12],
      [2, 8],
    ]);
    // The blows are dealt by where the attackers stand, so the one at +x takes the last health.
    expect(ofKind(events, 'died')).toEqual([expect.objectContaining({ character: 1, by: 2 })]);
    expect(ofKind(events, 'staggered')).toEqual([]);
    expect(health(sim, 1)).toBe(0);
  });

  it('both land, whichever fighter is listed first', async () => {
    // Timed by the tick on which it would hit, so that blows often cross.
    const entry = fc.record({
      beat: fc.integer({ min: 1, max: 3 }),
      late: fc.constantFrom(0, 0, 0, 1, 5),
      who: fc.nat(2),
      skill: fc.nat(2),
    });
    let crossed = 0;
    // Two that leap into the same room are a matter of who moves first, as two that walk are.
    const standing = GOBLIN_SKILLS.map((skill) => ({ ...skill, leap: 0 }));
    await fc.assert(
      fc.property(
        fc.array(entry, { minLength: 2, maxLength: 12 }),
        fc.array(fc.integer({ min: 1, max: 80 }), { minLength: 3, maxLength: 3 }),
        range(0, 360),
        fc.constantFrom([1, 0, 2], [2, 1, 0], [1, 2, 0]),
        (orders, healths, turned, order) => {
          const here = [
            { stats: WARRIOR, skills: WARRIOR_SKILLS, x: 0, z: 0, facing: 0 },
            { stats: GOBLIN, skills: standing, x: 1.4, z: 0.2, facing: 180 },
            { stats: GOBLIN, skills: standing, x: -0.2, z: 1.3, facing: turned },
          ].map((each, index) => ({
            ...each,
            stats: { ...each.stats, health: healths[index] ?? 1 },
          }));
          // `order[id]` is who stands in the list at place `id`.
          const play = (listed: readonly number[]) => {
            const sim = fight(listed.map((who) => placed(here[who] ?? {})));
            step(sim);
            const idOf = (who: number) => listed.indexOf(who);
            const hits: string[][] = [];
            for (let tick = 0; tick < 200; tick += 1) {
              step(
                sim,
                orders.flatMap(({ beat, late, who, skill }) => {
                  const skills = here[who]?.skills ?? [];
                  const chosen = skills[skill % skills.length] ?? STAB;
                  const start = beat * 60 + late - Math.round(chosen.windup * 60);
                  return start === tick ? [use(idOf(who), chosen)] : [];
                }),
              );
              hits.push(
                ofKind(sim.events, 'hit')
                  .map(({ by, character, rear }) => [listed[by], listed[character], rear].join(' '))
                  .sort(),
              );
              if (ofKind(sim.events, 'hit').length > 1) crossed += 1;
            }
            const end = [0, 1, 2].map((who) => {
              const { health, energy, action, until } = fighter(sim, idOf(who));
              const { dead, facing } = sim.characters[idOf(who)] ?? {};
              return { health, energy, action, until, dead, facing };
            });
            return { hits, end };
          };

          expect(play(order)).toEqual(play([0, 1, 2]));
        },
      ),
      { ...RUNS, numRuns: 300 },
    );
    expect(crossed).toBeGreaterThan(100);
  });
});

describe('the outcome', () => {
  it('tells once that the fight is over, and who is left', () => {
    const sim = duel(1.5, {}, { stats: { ...GOBLIN, health: 1 } });

    const events = run(sim, 120, use(0, CLEAVE));

    expect(ofKind(events, 'ended')).toEqual([{ kind: 'ended', winner: 'adventurers', tick: 29 }]);
    expect(events.map(({ kind }) => kind).filter((kind) => kind !== 'committed')).toEqual([
      'skillStarted',
      'hit',
      'died',
      'ended',
    ]);
  });

  it('waits until a whole side has fallen', () => {
    const sim = fight([
      placed({ skills: [CLEAVE] }),
      placed({ stats: { ...GOBLIN, health: 1 }, x: 1.5 }),
      placed({ stats: GOBLIN, x: -1.5 }),
    ]);
    step(sim);

    const events = run(sim, 60, use(0, CLEAVE));

    expect(ofKind(events, 'died')).toHaveLength(1);
    expect(ofKind(events, 'ended')).toEqual([]);
  });
});
