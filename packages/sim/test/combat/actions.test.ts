// One character at a time: the parts of an attack, commitment, feint, refusal, cooldown, energy,
// and what an attack does to walking and turning.
import type { Skill } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { actionOf, attackOf, type IWorldQuery, refusalOf, type Sim, step } from '../../src';
import { cosDegrees, sinDegrees } from '../../src/angles';
import { between as range, RUNS } from '../fixtures';
import {
  aim,
  BASH,
  CLEAVE,
  duel,
  energy,
  fight,
  GOBLIN,
  guard,
  health,
  LUNGE,
  move,
  ofKind,
  placed,
  run,
  SMASH,
  STAB,
  use,
  WARRIOR,
} from './fixtures';

const place = (sim: Sim, id = 0) => ({ ...sim.characters[id]?.position });
const facing = (sim: Sim, id = 0) => ({ ...sim.characters[id]?.facing });
const noise = (sim: Sim, id = 0) => sim.characters[id]?.noise;

describe('the phases of each skill of content, in ticks', () => {
  it.each<[Skill, number, number, number, number]>([
    [CLEAVE, 27, 16, 6, 24],
    [BASH, 15, 9, 3, 27],
    [SMASH, 54, 32, 3, 42],
    [STAB, 24, 14, 3, 21],
    [LUNGE, 36, 22, 6, 36],
  ])('$name', (skill, windup, commit, active, recovery) => {
    const goblins = skill === STAB || skill === LUNGE;
    const sim = goblins ? duel(1.5, { stats: GOBLIN }, { stats: WARRIOR }) : duel(1.5);
    const start = sim.tick + 1;
    const total = windup + active + recovery;

    for (let elapsed = 0; elapsed < total; elapsed += 1) {
      step(sim, elapsed === 0 ? [use(0, skill), aim(0, 1.5, 0)] : []);
      const phase = elapsed < windup ? 'windup' : elapsed < windup + active ? 'active' : 'recovery';
      expect(attackOf(sim, 0), `tick ${String(elapsed)}`).toMatchObject({
        skill: skill.id,
        phase,
        committed: elapsed >= commit,
        elapsed,
        progress: Math.min(1, elapsed / windup),
        ticks: { windup, commit, active, recovery },
      });
      expect(actionOf(sim, 0)).toEqual({ kind: 'attack', phase, skill: skill.id });
      expect(ofKind(sim.events, 'skillStarted')).toHaveLength(elapsed === 0 ? 1 : 0);
      expect(ofKind(sim.events, 'committed')).toHaveLength(elapsed === commit ? 1 : 0);
      // It hits on its first active tick, and once only.
      expect(ofKind(sim.events, 'hit')).toHaveLength(elapsed === windup ? 1 : 0);
    }

    step(sim);
    expect(sim.tick).toBe(start + total);
    expect(attackOf(sim, 0)).toBeNull();
    expect(actionOf(sim, 0)).toEqual({ kind: 'free', phase: null, skill: null });
  });

  it('gives its events with the character, the skill and the place', () => {
    const sim = duel(1.5);

    const events = run(sim, 40, use(0, CLEAVE));

    const at = { x: 0, y: 0, z: 0 };
    expect(ofKind(events, 'skillStarted')).toEqual([
      { kind: 'skillStarted', character: 0, skill: 'cleave', at, tick: 2 },
    ]);
    expect(ofKind(events, 'committed')).toEqual([
      { kind: 'committed', character: 0, skill: 'cleave', at, tick: 18 },
    ]);
    const there = { x: 1.5, y: 0, z: 0 };
    expect(ofKind(events, 'hit')).toEqual([
      {
        kind: 'hit',
        character: 1,
        by: 0,
        skill: 'cleave',
        damage: 20,
        rear: false,
        ambush: false,
        at: there,
        tick: 29,
      },
    ]);
    expect(ofKind(events, 'staggered')).toEqual([
      { kind: 'staggered', character: 1, by: 0, ticks: 15, at: there, tick: 29 },
    ]);
  });

  it('commits on the tick it starts when the share of the windup is nothing', () => {
    const sim = fight([placed({})]);
    const rules = (sim as unknown as { rules: { combat: { commitmentShare: number } } }).rules;
    rules.combat.commitmentShare = 0;

    const events = run(sim, 1, use(0, CLEAVE));

    expect(events.map(({ kind }) => kind)).toEqual(['skillStarted', 'committed']);
    expect(energy(sim)).toBe(85);
  });

  it('is committed once it can hit, when the share is the whole windup', () => {
    const sim = duel(1.5);
    const rules = (sim as unknown as { rules: { combat: { commitmentShare: number } } }).rules;
    rules.combat.commitmentShare = 1;

    const events = run(sim, 30, use(0, CLEAVE));

    expect(ofKind(events, 'committed')[0]?.tick).toBe(29);
    expect(ofKind(events, 'hit')[0]?.tick).toBe(29);
  });
});

describe('energy', () => {
  it('is paid at commitment, not before', () => {
    const sim = duel(3);

    run(sim, 16, use(0, CLEAVE));
    expect(energy(sim)).toBe(100);
    step(sim);
    expect(energy(sim)).toBe(85);
  });

  it('returns 20 a second once 60 ticks have passed without spending', () => {
    const sim = fight([placed({})]);
    // Commitment falls on tick 17.
    run(sim, 17, use(0, CLEAVE));
    expect(energy(sim)).toBe(85);

    run(sim, 60);
    expect(energy(sim)).toBe(85);
    step(sim);
    expect(energy(sim)).toBeCloseTo(85 + 20 / 60, 12);
    run(sim, 14);
    expect(energy(sim)).toBeCloseTo(90, 9);
    run(sim, 600);
    expect(energy(sim)).toBe(100);
  });

  it('is whole again after a whole second, so that it pays for what it should', () => {
    for (const cost of [20, 25, 30]) {
      const spent = { ...CLEAVE, id: 'spent', energy: 40, windup: 0 };
      const costly = { ...CLEAVE, id: 'costly', energy: cost };
      const sim = duel(9, { stats: { ...WARRIOR, energy: 40 }, skills: [spent, costly] });
      run(sim, 1, use(0, spent));
      expect(energy(sim)).toBe(0);

      // 60 ticks of waiting, and 3 for each of energy.
      run(sim, 60 + cost * 3);

      expect(energy(sim)).toBe(cost);
      expect(refusalOf(sim, 0, 'costly')).toBeNull();
    }
  });

  it('is not held back by what costs nothing', () => {
    const free = { ...CLEAVE, id: 'free', energy: 0 };
    const sim = fight([placed({ skills: [CLEAVE, free] })]);
    run(sim, 17, use(0, CLEAVE));
    run(sim, 61, use(0, free));
    expect(energy(sim)).toBeCloseTo(85 + 20 / 60, 12);
  });
});

describe('a feint', () => {
  it('drops an uncommitted attack for 10 energy and 9 ticks', () => {
    const sim = duel(1.5);
    run(sim, 10, use(0, CLEAVE));

    const events = run(sim, 1, guard(0));

    expect(events).toEqual([
      { kind: 'feinted', character: 0, skill: 'cleave', at: { x: 0, y: 0, z: 0 }, tick: 12 },
    ]);
    expect(energy(sim)).toBe(90);
    expect(actionOf(sim, 0)).toEqual({ kind: 'feint', phase: null, skill: 'cleave' });
    expect(attackOf(sim, 0)).toBeNull();
    // Ticks 12 to 20 are its recovery; on tick 21 it can start again.
    expect(ofKind(run(sim, 8, use(0, CLEAVE)), 'skillStarted')).toEqual([]);
    expect(actionOf(sim, 0).kind).toBe('feint');
    expect(ofKind(run(sim, 1, use(0, CLEAVE)), 'skillStarted')[0]?.tick).toBe(21);
    expect(ofKind(run(sim, 60), 'hit')).toHaveLength(1);
  });

  it('can be made up to the tick before commitment, and no later', () => {
    for (const [after, feints] of [
      [15, 1],
      [16, 0],
      [17, 0],
    ] as const) {
      const sim = duel(3);
      run(sim, after, use(0, CLEAVE));

      expect(ofKind(run(sim, 1, guard(0)), 'feinted'), `after ${String(after)}`).toHaveLength(
        feints,
      );
    }
  });

  it('needs the guard to be raised, not to be up already', () => {
    const sim = duel(1.5);

    const events = run(sim, 40, guard(0), use(0, CLEAVE));
    expect(ofKind(events, 'feinted')).toEqual([]);
    expect(ofKind(events, 'hit')).toHaveLength(1);

    run(sim, 40, guard(0, false));
    run(sim, 5, use(0, CLEAVE));
    expect(ofKind(run(sim, 1, guard(0)), 'feinted')).toHaveLength(1);
  });

  it('is not made by a guard raised on the tick the attack starts', () => {
    const sim = duel(1.5);

    const events = run(sim, 40, use(0, CLEAVE), guard(0));

    expect(ofKind(events, 'feinted')).toEqual([]);
    expect(ofKind(events, 'hit')).toHaveLength(1);
  });

  it('cannot be paid for by one with too little energy, so the attack goes on', () => {
    const cheap = { ...CLEAVE, energy: 5 };
    const sim = duel(1.5, { stats: { ...WARRIOR, energy: 9 }, skills: [cheap] });
    run(sim, 5, use(0, cheap));

    const events = run(sim, 1, guard(0));

    expect(events).toEqual([expect.objectContaining({ kind: 'refused', reason: 'energy' })]);
    expect(actionOf(sim, 0).kind).toBe('attack');
    expect(energy(sim)).toBe(9);
  });

  it('can be followed at once by turning, and moves as the dropped skill does', () => {
    const sim = duel(3);
    run(sim, 5, use(0, CLEAVE), move(0, 0, 1));
    const before = place(sim);

    run(sim, 1, guard(0), aim(0, -5, 0));

    expect(facing(sim).x).toBeLessThan(1);
    expect((place(sim).z ?? 0) - (before.z ?? 0)).toBeCloseTo((3 * 0.3) / 60, 12);
  });
});

describe('a refusal', () => {
  const refused = (sim: Sim, skill: Skill) =>
    run(sim, 1, use(0, skill)).map((event) => [
      event.kind,
      event.kind === 'refused' ? event.reason : null,
    ]);

  it('for a skill that the character does not have', () => {
    const sim = duel(1.5);

    expect(refused(sim, STAB)).toEqual([['refused', 'unknown']]);
    expect(refusalOf(sim, 0, STAB.id)).toBe('unknown');
    expect(actionOf(sim, 0).kind).toBe('free');
  });

  it('for too little energy, though exactly enough will do', () => {
    const short = duel(1.5, { stats: { ...WARRIOR, energy: 14 } });
    const enough = duel(1.5, { stats: { ...WARRIOR, energy: 15 } });

    expect(refused(short, CLEAVE)).toEqual([['refused', 'energy']]);
    expect(refused(enough, CLEAVE)).toEqual([['skillStarted', null]]);
  });

  it('for a cooldown, which runs from commitment', () => {
    const sim = duel(1.5);
    // Committed on tick 11, so ready on tick 251.
    run(sim, 10, use(0, BASH));

    run(sim, 238);
    expect(sim.tick).toBe(249);
    expect(refusalOf(sim, 0, BASH.id)).toBe('cooldown');
    expect(refused(sim, BASH)).toEqual([['refused', 'cooldown']]);
    expect(refusalOf(sim, 0, BASH.id)).toBeNull();
    expect(refused(sim, BASH)).toEqual([['skillStarted', null]]);
  });

  it('for a target skill with no enemy near the point aimed at', () => {
    const sim = duel(1.5);

    step(sim, [aim(0, 4.6, 0)]);
    expect(refused(sim, BASH)).toEqual([['refused', 'target']]);
    step(sim, [aim(0, 4.5, 0)]);
    expect(refused(sim, BASH)).toEqual([['skillStarted', null]]);
  });

  it('for a target skill before anyone has been noticed', () => {
    const sim = fight([placed({}), placed({ stats: GOBLIN, x: 1.5 })]);

    expect(refused(sim, BASH)).toEqual([['refused', 'target']]);
  });

  it('says which skill and who', () => {
    const sim = duel(9);

    expect(run(sim, 1, use(0, BASH))).toEqual([
      {
        kind: 'refused',
        character: 0,
        skill: 'shield-bash',
        reason: 'target',
        at: { x: 0, y: 0, z: 0 },
        tick: 2,
      },
    ]);
  });

  it('is not given to one who is busy for longer than a request waits', () => {
    const sim = duel(3);
    run(sim, 2, use(0, CLEAVE));

    expect(run(sim, 1, use(0, SMASH))).toEqual([]);
    expect(run(sim, 100).map(({ kind }) => kind)).not.toContain('skillStarted');
  });
});

describe('the target of a skill', () => {
  /** A Warrior at the origin facing +x, and two goblins either side of it. */
  const between = () => {
    const sim = fight([
      placed({}),
      placed({ stats: GOBLIN, x: 0, z: 1.5 }),
      placed({ stats: GOBLIN, x: 0, z: -1.5 }),
    ]);
    step(sim);
    return sim;
  };

  it('is the enemy nearest the point aimed at', () => {
    const sim = between();

    run(sim, 1, aim(0, 0, -0.5), use(0, BASH));

    expect(attackOf(sim, 0)?.target).toBe(2);
  });

  it('is the one with the lower id of two as near', () => {
    const sim = between();

    run(sim, 1, aim(0, -1, 0), use(0, BASH));

    expect(attackOf(sim, 0)?.target).toBe(1);
  });

  it('is the nearest to the character itself when it has not aimed', () => {
    const sim = duel(1.5);

    run(sim, 1, use(0, BASH));

    expect(attackOf(sim, 0)?.target).toBe(1);
  });

  it('is never the dead, nor one of its own side', () => {
    const sim = fight([
      placed({}),
      placed({ x: 1.5 }),
      placed({ stats: { ...GOBLIN, health: 1 }, x: -1.5 }),
    ]);
    step(sim);
    expect(refusalOf(sim, 0, BASH.id)).toBeNull();

    const events = run(sim, 80, aim(0, -1.5, 0), use(0, CLEAVE));

    expect(ofKind(events, 'died')).toHaveLength(1);
    expect(refusalOf(sim, 0, BASH.id)).toBe('target');
  });

  it('is turned to until commitment, whatever the aim', () => {
    const sim = between();

    // The point aimed at is ahead and a little towards the goblin at −z, a quarter turn away.
    run(sim, 1, aim(0, 2, -0.5), use(0, BASH));
    run(sim, 20);

    // Nine ticks at 9 degrees a tick, towards the goblin, and then committed.
    expect(facing(sim).x).toBeCloseTo(Math.cos((81 * Math.PI) / 180), 9);
    expect(facing(sim).z).toBeCloseTo(-Math.sin((81 * Math.PI) / 180), 9);
  });
});

describe('turning to a target', () => {
  it('stops when the target is no longer noticed', () => {
    let clear = true;
    const world: IWorldQuery = {
      lineOfSight: () => clear,
      sweep: () => false,
      ray: () => Infinity,
      ground: () => -Infinity,
    };
    const goblin = placed({ stats: GOBLIN, x: 0, z: 1.4, facing: 180 });
    const sim = fight([placed({}), goblin], world);
    step(sim);
    run(sim, 3, use(0, BASH));
    const turned = facing(sim);
    expect(turned.z).toBeGreaterThan(0.4);

    // It goes behind something, and sneaks on without a sound.
    clear = false;
    run(sim, 1);
    const lost = facing(sim);
    run(sim, 4);

    expect(facing(sim)).toEqual(lost);
    expect(attackOf(sim, 0)?.committed).toBe(false);
  });

  it('does not depend on who is listed first', async () => {
    let hits = 0;
    await fc.assert(
      fc.property(range(0, 360), range(0.8, 1.7), range(0, 360), (at, far, way) => {
        const turn = (degrees: number) => [cosDegrees(degrees), sinDegrees(degrees)] as const;
        const [x, z] = turn(at);
        const warrior = placed({});
        const goblin = placed({ stats: GOBLIN, x: x * far, z: z * far, facing: 0 });
        const play = (first: boolean) => {
          const id = first ? 0 : 1;
          const sim = fight(first ? [warrior, goblin] : [goblin, warrior]);
          step(sim);
          run(sim, 25, use(id, BASH), move(1 - id, ...turn(way)));
          return { facing: facing(sim, id), health: health(sim, 1 - id) };
        };

        const played = play(true);
        if (played.health < GOBLIN.health) hits += 1;
        expect(play(false)).toEqual(played);
      }),
      RUNS,
    );
    expect(hits).toBeGreaterThan(20);
  });
});

describe('an attack and movement', () => {
  it('turns towards the aim until commitment, and then keeps its facing to the end', () => {
    const sim = duel(9);
    run(sim, 1, use(0, SMASH), aim(0, -1, 5));

    const faced: string[] = [];
    for (let tick = 1; tick < 99; tick += 1) {
      step(sim, [aim(0, tick % 2 ? 5 : -5, -1)]);
      faced.push(JSON.stringify(facing(sim)));
    }
    // Ticks 1 to 31 turn; from commitment on tick 32 to the last tick of recovery, none does.
    expect(new Set(faced.slice(0, 31)).size).toBeGreaterThan(1);
    expect(new Set(faced.slice(30)).size).toBe(1);

    step(sim);
    expect(JSON.stringify(facing(sim))).not.toBe(faced[30]);
  });

  it.each<[Skill, number]>([
    [CLEAVE, 0.3 * 3],
    [BASH, 0],
    [SMASH, 0],
  ])('%#: walks at the share of walking speed its skill gives', (skill, speed) => {
    const sim = duel(9, {}, { x: 0, z: 2 });
    run(sim, 1, move(0, -1, 0), use(0, skill));

    for (let tick = 1; tick < 40; tick += 1) {
      const before = place(sim).x ?? 0;
      step(sim);
      expect((before - (place(sim).x ?? 0)) * 60).toBeCloseTo(speed, 9);
    }
  });

  it('cannot run, and sneaks no faster than it sneaks', () => {
    const fast = { ...CLEAVE, walkShare: 1 };
    for (const [pace, speed] of [
      ['run', 3],
      ['walk', 3],
      ['sneak', 1.5],
    ] as const) {
      const sim = fight([placed({ skills: [fast] })]);

      run(sim, 1, { kind: 'move', character: 0, x: 1, z: 0, pace }, use(0, fast));
      run(sim, 29);

      expect(place(sim).x, pace).toBeCloseTo(speed / 2, 9);
    }
  });

  it('is slowed all through its recovery and free again after it', () => {
    const sim = fight([placed({})]);
    run(sim, 57, move(0, 1, 0), use(0, CLEAVE));
    const slowed = place(sim).x ?? 0;
    expect(slowed).toBeCloseTo((57 * 0.3 * 3) / 60, 9);

    step(sim);

    expect((place(sim).x ?? 0) - slowed).toBeCloseTo(3 / 60, 12);
  });

  it('is loud until its blow is over, and then as loud as its walking', () => {
    const sim = duel(9);

    for (let elapsed = 0; elapsed < 57; elapsed += 1) {
      step(sim, elapsed === 0 ? [use(0, CLEAVE)] : []);
      expect(noise(sim), `tick ${String(elapsed)}`).toBe(elapsed < 33 ? 20 : 0);
    }
  });
});

describe('a staggered character', () => {
  /** The goblin stabs the Warrior, who is left staggered for 12 ticks from tick 26. */
  const staggered = () => {
    const sim = duel(1.5);
    const events = run(sim, 25, use(1, STAB));
    expect(ofKind(events, 'staggered')).toEqual([
      expect.objectContaining({ character: 0, by: 1, ticks: 12, tick: 26 }),
    ]);
    return sim;
  };

  it('cannot walk or turn, and can again when it is over', () => {
    const sim = staggered();
    const before = [place(sim), facing(sim)];

    for (let tick = 0; tick < 12; tick += 1) {
      step(sim, [move(0, 0, 1), aim(0, -5, 5)]);
      expect([place(sim), facing(sim)]).toEqual(before);
      expect(noise(sim)).toBe(0);
      expect(actionOf(sim, 0).kind).toBe('stagger');
    }
    step(sim);

    expect(actionOf(sim, 0).kind).toBe('free');
    expect(place(sim)).not.toEqual(before[0]);
    expect(facing(sim)).not.toEqual(before[1]);
  });

  it('cannot attack, and what it asks for is dropped', () => {
    const sim = staggered();

    for (let tick = 0; tick < 12; tick += 1) {
      step(sim, [use(0, CLEAVE)]);
      expect(sim.events.filter(({ kind }) => kind !== 'noticed')).toEqual([]);
    }
    step(sim, [use(0, CLEAVE)]);

    expect(ofKind(sim.events, 'skillStarted')).toHaveLength(1);
  });

  it('is not staggered at all by a skill that staggers for no time', () => {
    const soft = { ...STAB, stagger: 0 };
    const sim = duel(1.5, {}, { skills: [soft] });
    run(sim, 5, use(0, CLEAVE));

    const events = run(sim, 25, use(1, soft));

    expect(health(sim)).toBe(88);
    expect(ofKind(events, 'staggered').filter(({ character }) => character === 0)).toEqual([]);
  });
});

it('returns no energy to the dead', () => {
  const sim = fight([placed({ stats: { ...WARRIOR, energy: 20 } })]);
  run(sim, 17, use(0, CLEAVE));
  (sim.characters[0] as { dead: boolean }).dead = true;

  run(sim, 200);

  expect(energy(sim)).toBe(5);
});

it('gives the dead their own word, and lets them ask for nothing', () => {
  const sim = duel(1.5, {}, { stats: { ...GOBLIN, health: 1 } });
  run(sim, 30, use(0, CLEAVE), move(1, 0, 1));

  expect(actionOf(sim, 1)).toEqual({ kind: 'dead', phase: null, skill: null });
  expect(run(sim, 5, use(1, STAB))).toEqual([]);
  expect(health(sim, 1)).toBe(0);
});
