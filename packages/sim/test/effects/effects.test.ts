import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createSim, describeEffects, effectsOf, hashSim, type Sim, step } from '../../src';
import { GOBLINS } from '../brain/scenes';
import { open, RUNS } from '../fixtures';
import { aim, fighter, health, move, ofKind, placed, run, use } from '../combat/fixtures';
import {
  CLEAVE,
  EFFECTS,
  effect,
  gives,
  GOBLIN,
  HOLD,
  numbersOf,
  pair,
  running,
  STAB,
  tough,
  WARRIOR,
  WITH_EFFECTS,
} from './fixtures';

const WINDUP = 24;

/** The goblin strikes the Warrior once, and the fight runs on until the blow has landed. */
function struck(sim: Sim, ticks = WINDUP + 1) {
  return run(sim, ticks, use(1, STAB));
}

describe('an effect', () => {
  it('lies on whom a skill hits, and is told of', () => {
    const sim = pair({}, { skills: [gives('bleeding')] });

    const events = struck(sim);

    expect(ofKind(events, 'afflicted')).toMatchObject([
      { character: 0, by: 1, effect: 'bleeding' },
    ]);
    expect(effectsOf(sim, 0)).toEqual([{ effect: 'bleeding', count: 1, left: 1200 }]);
    expect(effectsOf(sim, 1)).toEqual([]);
  });

  it('is not given by a blow that is blocked', () => {
    const sim = pair({}, { skills: [gives('bleeding')] });
    step(sim, [{ kind: 'guard', character: 0, up: true }]);

    struck(sim);

    expect(effectsOf(sim, 0)).toEqual([]);
  });

  it('takes its harm once for each interval, and says so', () => {
    const sim = pair({}, { skills: [gives('poison')] });
    struck(sim);
    const after = health(sim);

    const events = run(sim, 7 * 60);

    const hurt = ofKind(events, 'hurt');
    expect(hurt).toHaveLength(6);
    expect(hurt.every(({ damage, effect: id }) => damage === 1 && id === 'poison')).toBe(true);
    expect(hurt.map(({ tick }) => tick - (hurt[0]?.tick ?? 0))).toEqual([
      0, 60, 120, 180, 240, 300,
    ]);
    expect(health(sim)).toBe(after - 6);
    expect(ofKind(events, 'relieved')).toMatchObject([{ character: 0, effect: 'poison' }]);
    expect(effectsOf(sim, 0)).toEqual([]);
  });

  it.each(['poison', 'bleeding'])(
    'starts only its time again when %s is given anew, and its harm keeps its beat',
    (id) => {
      const sim = pair(
        { stats: tough(WARRIOR, { health: 1000 }) },
        { stats: tough(GOBLIN, { energy: 1000 }), skills: [gives(id)] },
      );
      // Given every 50 ticks, more often than its harm of every 60: at its most, after three.
      const events = [0, 1, 2, 3, 4, 5].flatMap(() => run(sim, 50, use(1, STAB)));

      expect(ofKind(events, 'afflicted')).toHaveLength(6);
      const ticks = ofKind(events, 'hurt').map(({ tick }) => tick);
      const first = ofKind(events, 'afflicted')[0]?.tick ?? 0;
      expect(ticks).toEqual([60, 120, 180, 240].map((after) => first + after));
    },
  );

  it('ends on the very tick on which its time is up', () => {
    const sim = pair({}, { skills: [gives('poison')] });

    const events = [...struck(sim), ...run(sim, 7 * 60)];

    const [given] = ofKind(events, 'afflicted');
    const [ended] = ofKind(events, 'relieved');
    expect((ended?.tick ?? NaN) - (given?.tick ?? NaN)).toBe(6 * 60);
  });

  it('starts its time again when it is given anew', () => {
    const sim = pair({}, { skills: [gives('poison')] });
    struck(sim);
    run(sim, 90);
    expect(effectsOf(sim, 0)[0]?.left).toBe(270);

    struck(sim);

    expect(effectsOf(sim, 0)).toEqual([{ effect: 'poison', count: 1, left: 360 }]);
  });

  it('a stack never passes its most', () => {
    const sim = pair(
      { stats: tough(WARRIOR, { health: 1000 }) },
      { stats: tough(GOBLIN, { energy: 1000 }), skills: [gives('bleeding')] },
    );
    const counts: number[] = [];
    for (let blow = 0; blow < 5; blow += 1) {
      run(sim, 100, use(1, STAB));
      counts.push(effectsOf(sim, 0)[0]?.count ?? 0);
    }

    expect(counts).toEqual([1, 2, 3, 3, 3]);
    const hurt = ofKind(run(sim, 60), 'hurt');
    expect(hurt).toMatchObject([{ damage: 3 }]);
  });

  it('harm over time can kill, and the fight ends on that tick', () => {
    // The stab leaves him with 2.
    const sim = pair(
      { stats: tough(WARRIOR, { health: STAB.damage + 2 }) },
      { skills: [gives('bleeding')] },
    );
    struck(sim);

    const events = run(sim, 180);

    const [died] = ofKind(events, 'died');
    const [ended] = ofKind(events, 'ended');
    expect(died).toMatchObject({ character: 0, by: 1 });
    expect(ended).toMatchObject({ winner: 'greenskins', tick: died?.tick });
    expect(ofKind(events, 'hurt').at(-1)?.tick).toBe(died?.tick);
    expect(numbersOf(sim, 0).dead).toBe(true);
    expect(health(sim)).toBe(0);
    expect(effectsOf(sim, 0)).toEqual([]);
  });

  it('takes no more health once the fight is over, and the fight ends once', () => {
    // The Warrior bleeds, then kills the goblin with one Cleave.
    const sim = pair(
      { stats: tough(WARRIOR, { health: STAB.damage + 3 }) },
      { stats: tough(GOBLIN, { health: CLEAVE.damage }), skills: [gives('bleeding')] },
    );
    struck(sim);
    run(sim, 30);

    const events = [...run(sim, 1, use(0, CLEAVE)), ...run(sim, 25 * 60)];

    expect(ofKind(events, 'ended')).toHaveLength(1);
    expect(health(sim)).toBeGreaterThan(0);
    expect(effectsOf(sim, 0)).toEqual([]);
  });

  it('is given on use to its own user, when the windup ends', () => {
    const sim = pair({ skills: [HOLD] }, {}, 3.5);

    const events = run(sim, 40, use(0, HOLD));

    expect(ofKind(events, 'afflicted')).toMatchObject([
      { character: 0, by: 0, effect: 'hold-ground', tick: 2 + 12 },
    ]);
  });

  it('is not given by a use that was broken off before its windup ended', () => {
    const sim = pair({ skills: [HOLD] }, {}, 3.5);

    run(sim, 30, use(0, HOLD), { kind: 'dodge', character: 0 });

    expect(effectsOf(sim, 0)).toEqual([]);
  });

  it('refuses a dodge while one lies on its character that forbids it', () => {
    const sim = pair({ skills: [HOLD] }, {}, 3.5);
    run(sim, 200, use(0, HOLD));

    const refused = ofKind(run(sim, 1, { kind: 'dodge', character: 0 }), 'refused');
    expect(refused).toMatchObject([{ character: 0, skill: null, reason: 'held' }]);

    run(sim, 100);
    expect(ofKind(run(sim, 1, { kind: 'dodge', character: 0 }), 'dodged')).toHaveLength(1);
  });

  it('is refused at the start when a skill names one that there is not', () => {
    expect(() => pair({}, { skills: [gives('curse')] })).toThrow("no effect 'curse'");
  });

  it('is part of the hash, and so is the generator for rules', () => {
    const sim = pair({}, { skills: [gives('bleeding')] });
    struck(sim);
    const before = hashSim(sim);

    const active = running(sim).effects[0]?.[0];
    if (active) active.count += 1;
    const more = hashSim(sim);
    running(sim).chance.next();

    expect(more).not.toBe(before);
    expect(hashSim(sim)).not.toBe(more);
  });

  it('is described as a copy', () => {
    const sim = pair({}, { skills: [gives('bleeding')] });
    struck(sim);

    const [copy] = describeEffects(sim, 0);
    expect(copy).toMatchObject({ effect: 'bleeding', count: 1, by: 1 });
    expect(copy).not.toBe(running(sim).effects[0]?.[0]);
  });

  it('is written into the list that is handed in', () => {
    const sim = pair({}, { skills: [gives('bleeding')] });
    const out = effectsOf(sim, 0);
    struck(sim);

    expect(effectsOf(sim, 0, out)).toBe(out);
    const [first] = out;
    step(sim);
    expect(effectsOf(sim, 0, out)[0]).toBe(first);
  });
});

describe('the numbers of a character', () => {
  it('are worked out from what content states', () => {
    const sim = pair({}, { skills: [gives('leg-wound', 'head-wound', 'arm-wound')] });

    struck(sim);

    const { base, stats, windupFactor } = numbersOf(sim, 0);
    expect(base).toEqual(WARRIOR);
    expect(stats.speed).toEqual({ sneak: 1.5 * 0.7, walk: 3 * 0.7, run: 5 * 0.7 });
    expect(stats.dodge.distance).toBe(3 * 0.7);
    expect(stats.sight).toMatchObject({
      cone: 120 * 0.6,
      lit: 14 * 0.7,
      dark: 6 * 0.7,
      around: 2 * 0.7,
      flame: 24,
    });
    expect(windupFactor).toBe(1.25);
  });

  it('when an effect ends the numbers are what content states', async () => {
    await fc.assert(
      fc.property(
        fc.subarray(['hobbled', 'steadied', 'hold-ground', 'poison'], { minLength: 1 }),
        (ids) => {
          const sim = pair({}, { skills: [gives(...ids)] });
          struck(sim);
          expect(effectsOf(sim, 0)).toHaveLength(ids.length);

          run(sim, 8 * 60);

          const { base, stats, windupFactor, canDodge } = numbersOf(sim, 0);
          expect(effectsOf(sim, 0)).toEqual([]);
          expect(stats).toEqual(base);
          expect(windupFactor).toBe(1);
          expect(canDodge).toBe(true);
        },
      ),
      { ...RUNS, numRuns: 30 },
    );
  });

  it('two effects on one number multiply, in either order', () => {
    const walkOf = (...ids: string[]) => {
      const sim = pair({}, { skills: [gives(...ids)] });
      struck(sim);
      return numbersOf(sim, 0).stats.speed.walk;
    };

    expect(walkOf('hobbled', 'leg-wound')).toBe(3 * (0.5 * 0.7));
    expect(walkOf('leg-wound', 'hobbled')).toBe(walkOf('hobbled', 'leg-wound'));
    expect(walkOf('hobbled', 'leg-wound', 'steadied')).toBe(
      walkOf('steadied', 'leg-wound', 'hobbled'),
    );
  });

  it('slow the walk, shorten the dodge and lengthen the windup', () => {
    const rules = WITH_EFFECTS;
    const travelled = (skills: ReturnType<typeof gives>, then: 'walk' | 'dodge') => {
      const sim = pair({}, { skills: [skills] }, 1.5, rules);
      struck(sim);
      run(sim, 100);
      const before = numbersOf(sim, 0).position.x;
      if (then === 'walk') run(sim, 60, move(0, -1, 0));
      else run(sim, 30, { kind: 'dodge', character: 0 });
      return before - numbersOf(sim, 0).position.x;
    };

    expect(travelled(gives(), 'walk')).toBeCloseTo(3, 6);
    expect(travelled(gives('leg-wound'), 'walk')).toBeCloseTo(2.1, 6);
    expect(travelled(gives('leg-wound'), 'dodge')).toBeCloseTo(2.1, 6);

    const sim = pair({}, { skills: [gives('arm-wound')] });
    struck(sim);
    run(sim, 100);
    run(sim, 1, aim(0, 5, 0), use(0, CLEAVE));
    const { since, activeAt } = fighter(sim, 0);
    expect(activeAt - since).toBe(Math.round(CLEAVE.windup * 60 * 1.25));
  });

  it('are what a brain reckons its own feet and blows by', () => {
    const goblin = placed({ stats: GOBLIN, x: 1.5, facing: 180, control: 'brain' });
    const sim = createSim({
      seed: 1,
      world: open,
      lights: [],
      rules: WITH_EFFECTS,
      characters: [
        placed({ skills: [gives('leg-wound', 'arm-wound')] }),
        { ...goblin, personality: GOBLINS },
      ],
    });
    step(sim);
    const [unhurt] = structuredClone(running(sim).views[1]?.own.moves ?? []);
    run(sim, WINDUP + 2, use(0, STAB));

    const { stats } = numbersOf(sim, 1);
    expect(stats.speed.walk).toBe(GOBLIN.speed.walk * 0.7);
    expect(running(sim).views[1]?.own).toMatchObject({
      walk: stats.speed.walk / 60,
      run: stats.speed.run / 60,
      dodgeDistance: stats.dodge.distance,
    });
    const [blow] = running(sim).views[1]?.own.moves ?? [];
    expect(blow?.windup).toBe(Math.round((unhurt?.windup ?? NaN) * 1.25));
    expect(blow?.commit).toBeGreaterThan(unhurt?.commit ?? NaN);
    expect(blow?.creep).toBeCloseTo((unhurt?.creep ?? NaN) * 0.7, 12);
  });

  it('narrow what it sees', () => {
    // Behind a narrowed cone and past a shortened range, 10 m to one side of straight ahead.
    const sim = pair({}, { skills: [gives('head-wound')] });
    struck(sim);

    const { stats } = numbersOf(sim, 0);
    expect(stats.sight.cone).toBe(72);
    expect(stats.sight.lit).toBeCloseTo(9.8, 9);
  });
});

describe('health', () => {
  it('health falls only through damage()', async () => {
    const skills = [gives('bleeding'), gives('poison')];
    await fc.assert(
      fc.property(
        fc.array(fc.record({ tick: fc.integer({ min: 1, max: 600 }), who: fc.nat(1) }), {
          minLength: 10,
          maxLength: 30,
        }),
        fc.integer({ min: 20, max: 80 }),
        (orders, most) => {
          const sim = pair(
            { stats: tough(WARRIOR, { health: most }) },
            { stats: tough(GOBLIN, { health: most }), skills: [...skills] },
          );
          for (let tick = 0; tick < 900; tick += 1) {
            const before = [health(sim, 0), health(sim, 1)];
            step(
              sim,
              orders
                .filter((order) => order.tick === tick)
                .map(({ who }) => use(who, who === 0 ? CLEAVE : (skills[tick % 2] ?? STAB))),
            );
            const taken = [0, 0];
            for (const event of sim.events) {
              if (event.kind !== 'hit' && event.kind !== 'hurt') continue;
              taken[event.character] = (taken[event.character] ?? 0) + event.damage;
            }
            for (const id of [0, 1]) {
              const lost = (before[id] ?? 0) - health(sim, id);
              if (Math.abs(lost - (taken[id] ?? 0)) > 1e-9 || health(sim, id) < 0) {
                expect.fail(`tick ${String(sim.tick)}: ${String(lost)} of ${String(taken[id])}`);
              }
              if (health(sim, id) === 0 && !numbersOf(sim, id).dead) {
                expect.fail('one with no health stands');
              }
            }
          }
        },
      ),
      { ...RUNS, numRuns: 25 },
    );
  });

  it('is only as much lost as was left', () => {
    const sim = pair({ stats: tough(WARRIOR, { health: 4 }) }, { skills: [gives('bleeding')] });

    const events = struck(sim);

    expect(ofKind(events, 'hit')).toMatchObject([{ damage: 4 }]);
    // One who falls under a blow takes nothing with him.
    expect(effectsOf(sim, 0)).toEqual([]);
    expect(ofKind(events, 'afflicted')).toEqual([]);
  });
});

it('needs no effect that content does not have', () => {
  expect(Object.keys(EFFECTS)).toContain('bleeding');
  expect(effect('x').harm).toBeNull();
});
