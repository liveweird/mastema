// The guard: raising and lowering it, the block, the parry and the broken guard.
import type { Character, Skill } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { actionOf, type Command, guardOf, type Sim, type SimEvent, step } from '../../src';
import { between, RUNS } from '../fixtures';
import {
  aim,
  BASH,
  CLEAVE,
  dodge,
  duel,
  energy,
  fight,
  fighter,
  GOBLIN,
  guard,
  health,
  move,
  ofKind,
  placed,
  play,
  run,
  SMASH,
  STAB,
  use,
  WARRIOR,
} from './fixtures';

/** A skill that spends and does nothing else: it is over in a few ticks. */
const spending = (energy: number): Skill => ({
  ...CLEAVE,
  id: 'spent',
  energy,
  windup: 0,
  damage: 0,
  stagger: 0,
});

/** A goblin's stab asked for on this tick hits 24 ticks later. */
const ASKED = 2;
const HIT = ASKED + 24;

/** What so many ticks past its first 12 cost a guard. */
const held = (ticks: number): number => (5 / 60) * ticks;
/** And what one raised on tick 4 has cost before that hit. The tick of the hit itself comes on top. */
const WAITED = held(HIT - 4 - 12);

/** What became of the blow: the kind of each event of a contact. */
const outcome = (events: readonly SimEvent[]) =>
  events
    .map(({ kind }) => kind)
    .filter((kind) => ['hit', 'blocked', 'parried', 'guardBroken'].includes(kind));

/** A goblin stabs the Warrior, who is told to raise and lower his guard as the script says. */
function stabbed(
  script: Readonly<Record<number, boolean>>,
  warrior: Parameters<typeof duel>[1] = {},
) {
  const sim = duel(1.5, warrior);
  const commands = Object.fromEntries(
    Object.entries(script).map(([tick, up]) => [tick, [guard(0, up)]]),
  );
  commands[ASKED] = [...(commands[ASKED] ?? []), use(1, STAB)];
  return { sim, events: play(sim, HIT, commands) };
}

describe('a raised guard', () => {
  it('is up at once, with its parry window open, and is what the character does', () => {
    const sim = duel(9);

    run(sim, 1, guard(0));

    expect(guardOf(sim, 0)).toEqual({ elapsed: 0, parrying: true });
    expect(actionOf(sim, 0)).toEqual({ kind: 'guard', phase: null, skill: null });
    run(sim, 11);
    expect(guardOf(sim, 0)).toEqual({ elapsed: 11, parrying: true });
    run(sim, 1);
    expect(guardOf(sim, 0)).toEqual({ elapsed: 12, parrying: false });
  });

  it('stays up for at least 12 ticks, so that a tap is a whole parry attempt', () => {
    const sim = duel(9);
    run(sim, 1, guard(0));
    const up = [guardOf(sim, 0) !== null];
    for (let tick = 1; tick < 14; tick += 1) {
      step(sim, tick === 1 ? [guard(0, false)] : []);
      up.push(guardOf(sim, 0) !== null);
    }

    expect(up).toEqual([...Array<boolean>(12).fill(true), false, false]);
  });

  it('is lowered at once when it has been up for longer than that', () => {
    const sim = duel(9);
    run(sim, 20, guard(0));

    run(sim, 1, guard(0, false));

    expect(guardOf(sim, 0)).toBeNull();
    expect(actionOf(sim, 0).kind).toBe('free');
  });

  it('walks at 0.6 of walking speed, cannot run, sneaks as it sneaks, and turns', () => {
    for (const [pace, speed] of [
      ['run', 1.8],
      ['walk', 1.8],
      ['sneak', 1.5],
    ] as const) {
      const sim = duel(9, {}, { x: 0, z: 9 });
      run(sim, 1, guard(0), { kind: 'move', character: 0, x: 1, z: 0, pace });
      run(sim, 29);

      expect(sim.characters[0]?.position.x, pace).toBeCloseTo(speed / 2, 9);
      run(sim, 1, aim(0, -5, 0.1));
      expect(sim.characters[0]?.facing.x).toBeLessThan(1);
    }
  });

  it('lets no energy return while it is up, and 20 in a second while it is down', () => {
    const spent = spending(40);
    const gained = (up: boolean) => {
      const sim = duel(9, { skills: [spent] });
      run(sim, 1, use(0, spent));
      // It is free again after 30 ticks, and energy returns from 60 ticks after it paid.
      run(sim, 60, guard(0, up));
      const before = energy(sim);
      run(sim, 60);
      return energy(sim) - before;
    };

    expect(gained(true)).toBe(-5);
    expect(gained(false)).toBe(20);
  });

  it('costs nothing for its 12 ticks, and 5 a second from then on', () => {
    const sim = duel(9);

    run(sim, 12, guard(0));
    expect(energy(sim)).toBe(100);

    run(sim, 60);
    expect(energy(sim)).toBe(95);
    run(sim, 60 * 5);
    expect(energy(sim)).toBe(70);
  });

  it('is no spending: energy returns as soon as it is down', () => {
    const sim = duel(9);
    run(sim, 12 + 120, guard(0));
    expect(energy(sim)).toBe(90);

    run(sim, 30, guard(0, false));

    expect(energy(sim)).toBe(100);
  });

  it('costs an enemy as much', () => {
    const sim = duel(9);

    run(sim, 12 + 60, guard(1));

    expect(energy(sim, 1)).toBe(GOBLIN.energy - 5);
  });

  it('outlasts the energy, and the next blow breaks it', () => {
    const sim = duel(1.5);
    // 100 at 5 a second.
    run(sim, 12 + 20 * 60 + 30, guard(0));
    expect(energy(sim)).toBe(0);
    expect(actionOf(sim, 0).kind).toBe('guard');

    const events = run(sim, 30, use(1, STAB));

    expect(outcome(events)).toEqual(['guardBroken']);
    expect(health(sim)).toBe(100);
  });
});

describe('a block', () => {
  it('takes the guard cost in energy instead of health, and alerts and is heard', () => {
    const { sim, events } = stabbed({ 4: true });

    expect(ofKind(events, 'blocked')).toEqual([
      {
        kind: 'blocked',
        character: 0,
        by: 1,
        skill: 'goblin-stab',
        energy: 18,
        at: { x: 0, y: 0, z: 0 },
        tick: HIT,
      },
    ]);
    expect(outcome(events)).toEqual(['blocked']);
    expect(ofKind(events, 'staggered')).toEqual([]);
    expect(health(sim)).toBe(100);
    expect(energy(sim)).toBeCloseTo(82 - WAITED - held(1), 9);
    expect(sim.characters.map(({ noise }) => noise)).toEqual([20, 20]);
    expect(fighter(sim, 1).action).toBe('attack');
  });

  it("costs the skill's guard cost times the defender's factor", () => {
    const sim = duel(1.5);

    play(sim, 29, { 2: [use(0, CLEAVE)], 3: [guard(1)] });

    expect(health(sim, 1)).toBe(60);
    expect(energy(sim, 1)).toBeCloseTo(70 - 20 * 1.5 - held(15), 9);
  });

  it('hits the one who blocks no more, for the use has had its blow', () => {
    const long: Skill = { ...STAB, active: 1 };
    const sim = duel(1.5, {}, { skills: [long] });

    const events = play(sim, HIT + 59, { [ASKED]: [use(1, long)], 3: [guard(0)] });

    expect(outcome(events)).toEqual(['blocked']);
  });

  it('a blocked hit never costs health', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(STAB, CLEAVE, BASH, SMASH),
        between(0, 100),
        between(0, 1000),
        between(0, 5),
        (skill, left, guardCost, costFactor) => {
          const blow = { ...skill, guardCost, aim: { kind: 'cone', reach: 2, arc: 90 } as const };
          const sim = duel(
            1.5,
            {
              stats: {
                ...WARRIOR,
                energy: Math.max(1, left),
                guard: { arc: 150, costFactor, parryStagger: 1.2 },
              },
            },
            { skills: [blow] },
          );
          const events = play(sim, 80, { 2: [use(1, blow)], 3: [guard(0)] });

          expect(outcome(events)).toHaveLength(1);
          expect(health(sim)).toBe(100);
          expect(energy(sim)).toBeGreaterThanOrEqual(0);
        },
      ),
      RUNS,
    );
  });

  it('a guard held since before the window blocks and never parries', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 12, max: HIT - 2 }), (before) => {
        const { events } = stabbed({ [HIT - before]: true });

        expect(outcome(events)).toEqual(['blocked']);
      }),
      RUNS,
    );
  });
});

describe('a broken guard', () => {
  const left = (amount: number) => stabbed({ 4: true }, { stats: { ...WARRIOR, energy: amount } });

  it('is what a block that empties the energy exactly gives: a stagger of 60', () => {
    const { sim, events } = left(18 + WAITED);

    expect(outcome(events)).toEqual(['guardBroken']);
    expect(ofKind(events, 'guardBroken')).toEqual([
      expect.objectContaining({ character: 0, by: 1, skill: 'goblin-stab', tick: HIT }),
    ]);
    expect(ofKind(events, 'staggered')).toEqual([
      expect.objectContaining({ character: 0, by: 1, ticks: 60 }),
    ]);
    expect([health(sim), energy(sim)]).toEqual([100, 0]);
    expect(guardOf(sim, 0)).toBeNull();
    expect(actionOf(sim, 0).kind).toBe('stagger');
    run(sim, 60);
    expect(actionOf(sim, 0).kind).toBe('stagger');
    run(sim, 1);
    // Still held, it goes up again, and can only block.
    expect(guardOf(sim, 0)).toEqual({ elapsed: 0, parrying: false });
  });

  it('is emptied exactly by a cost that does not come out even', () => {
    // 3 times 0.7 is a hair less than 2.1 in a computer.
    const stats: Character = {
      ...WARRIOR,
      energy: 2.1 + WAITED,
      guard: { arc: 150, costFactor: 0.7, parryStagger: 1.2 },
    };
    const sim = duel(1.5, { stats }, { skills: [{ ...STAB, guardCost: 3 }] });

    const events = play(sim, HIT, { [ASKED]: [use(1, STAB)], 4: [guard(0)] });

    expect(outcome(events)).toEqual(['guardBroken']);
    expect(energy(sim)).toBe(0);
  });

  it('is not given by one that leaves a little', () => {
    const { sim, events } = left(19 + WAITED);

    expect(outcome(events)).toEqual(['blocked']);
    expect(energy(sim)).toBeCloseTo(1 - held(1), 9);
    expect(actionOf(sim, 0).kind).toBe('guard');
  });

  it('is given by any block that costs something to one with nothing left', () => {
    const spent = spending(100);
    const sim = duel(1.5, { skills: [spent] });
    run(sim, 32, use(0, spent));
    expect(energy(sim)).toBe(0);

    const events = run(sim, 26, guard(0), use(1, STAB));

    expect(outcome(events)).toEqual(['guardBroken']);
  });

  it('is not given by a blow that costs a guard nothing', () => {
    const free = { ...STAB, guardCost: 0 };
    const spent = spending(100);
    const sim = duel(1.5, { skills: [spent] }, { skills: [free] });
    run(sim, 32, use(0, spent));

    const events = run(sim, 26, guard(0), use(1, free));

    expect(outcome(events)).toEqual(['blocked']);
  });

  it('energy emptied by a block breaks the guard, and the stagger is as long as content says', async () => {
    let broken = 0;
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100 }),
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 1, max: 100 }),
        (amount, guardCost, ticks) => {
          const blow = { ...STAB, guardCost };
          const sim = duel(
            1.5,
            { stats: { ...WARRIOR, energy: amount + WAITED } },
            { skills: [blow] },
          );
          const rules = (sim as unknown as { rules: { combat: { guard: object } } }).rules;
          Object.assign(rules.combat.guard, { breakStagger: ticks / 60 });

          const events = play(sim, HIT, { [ASKED]: [use(1, blow)], 4: [guard(0)] });

          const empties = guardCost > 0 && guardCost >= amount;
          if (empties) broken += 1;
          expect(outcome(events)).toEqual([empties ? 'guardBroken' : 'blocked']);
          expect(ofKind(events, 'staggered').map((each) => each.ticks)).toEqual(
            empties ? [ticks] : [],
          );
          expect(energy(sim)).toBeCloseTo(Math.max(0, amount - guardCost - held(1)), 9);
        },
      ),
      { ...RUNS, numRuns: 300 },
    );
    expect(broken).toBeGreaterThan(50);
  });
});

describe('a parry', () => {
  it('costs nothing and staggers the attacker for 72', () => {
    const { sim, events } = stabbed({ [HIT - 6]: true });

    expect(ofKind(events, 'parried')).toEqual([
      {
        kind: 'parried',
        character: 0,
        by: 1,
        skill: 'goblin-stab',
        at: { x: 0, y: 0, z: 0 },
        tick: HIT,
      },
    ]);
    expect(outcome(events)).toEqual(['parried']);
    expect(ofKind(events, 'staggered')).toEqual([
      expect.objectContaining({ character: 1, by: 0, ticks: 72 }),
    ]);
    expect([health(sim), energy(sim)]).toEqual([100, 100]);
    expect(sim.characters.map(({ noise }) => noise)).toEqual([20, 20]);
    expect(actionOf(sim, 0).kind).toBe('guard');
  });

  it('staggers for as long as the one who parries states, whoever strikes', () => {
    // The Warrior cleaves, and the goblin raises its guard 6 ticks before.
    const sim = duel(1.5);
    const lands = ASKED + Math.round(CLEAVE.windup * 60);

    const events = play(sim, lands + 1, { [ASKED]: [use(0, CLEAVE)], [lands - 6]: [guard(1)] });

    expect(outcome(events)).toEqual(['parried']);
    expect(ofKind(events, 'staggered')).toEqual([
      expect.objectContaining({ character: 0, by: 1, ticks: 54 }),
    ]);
  });

  it.each<[string, number, string]>([
    ['on the tick of the hit', 0, 'parried'],
    ['11 ticks before it', 11, 'parried'],
    ['12 ticks before it', 12, 'blocked'],
    ['a tick too late', -1, 'hit'],
  ])('is what a guard raised %s gives', (_when, before, gives) => {
    const sim = duel(1.5);

    const events = play(sim, HIT + 1, {
      [ASKED]: [use(1, STAB)],
      [HIT - before]: [guard(0)],
    });

    expect(outcome(events)).toEqual([gives]);
  });

  it('can be made with a tap', () => {
    const { events } = stabbed({ [HIT - 11]: true, [HIT - 10]: false });

    expect(outcome(events)).toEqual(['parried']);
  });

  it('stops a skill that interrupts, whose interrupt does nothing to a guard', () => {
    const sim = duel(1.5);

    const events = play(sim, 17, { 2: [use(0, BASH)], 17: [guard(1)] });

    expect(outcome(events)).toEqual(['parried']);
    expect(fighter(sim, 0)).toMatchObject({ action: 'stagger', until: 18 + 54 });
    expect([health(sim, 1), energy(sim, 1)]).toEqual([60, 70]);
  });

  it('a guard raised on the tick of the hit parries it', async () => {
    await fc.assert(
      fc.property(
        fc.constantFrom(STAB, CLEAVE, BASH, SMASH),
        between(-60, 60),
        fc.boolean(),
        (skill, degrees, tapped) => {
          const blow: Skill = { ...skill, aim: { kind: 'cone', reach: 2, arc: 90 } };
          const sim = duel(1.5, { facing: degrees }, { skills: [blow] });
          const lands = ASKED + Math.round(blow.windup * 60);

          const events = play(sim, lands, {
            [ASKED]: [use(1, blow)],
            [lands]: [guard(0)],
            ...(tapped && { [lands + 1]: [guard(0, false)] }),
          });

          expect(outcome(events)).toEqual(['parried']);
          expect(health(sim)).toBe(100);
        },
      ),
      RUNS,
    );
  });

  it('a guard raised again within the re-arming time never parries', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 40 }),
        fc.integer({ min: 0, max: 44 }),
        fc.integer({ min: 0, max: 40 }),
        (held, down, after) => {
          const sim = duel(1.5);
          // Raised on tick 2 and let go after `held` ticks, it comes down once 12 ticks are over.
          const lowered = 2 + Math.max(12, held);
          const again = lowered + down;
          const hit = again + after;
          const asked = hit - 24;
          const script: Record<number, Command[]> = {
            2: [guard(0)],
            [2 + held]: [guard(0, false)],
          };
          script[again] = [...(script[again] ?? []), guard(0)];
          if (asked < 2) return;
          script[asked] = [...(script[asked] ?? []), use(1, STAB)];

          const events = play(sim, hit, script);

          expect(ofKind(events, 'parried')).toEqual([]);
        },
      ),
      { ...RUNS, numRuns: 300 },
    );
  });

  it.each<[number, string]>([
    [44, 'blocked'],
    [45, 'parried'],
  ])('after %s ticks down, a new press is %s', (down, gives) => {
    const sim = duel(1.5);
    // Down from tick 30.
    const again = 30 + down;

    const events = play(sim, again, {
      2: [guard(0)],
      30: [guard(0, false)],
      [again - 24]: [use(1, STAB)],
      [again]: [guard(0)],
    });

    expect(outcome(events)).toEqual([gives]);
  });

  it.each<[number, boolean]>([
    [44, false],
    [45, true],
  ])('%s ticks after a hit took the guard down, a new press can parry: %s', (down, parrying) => {
    // Stabbed in the back, where no guard covers: it is down from the tick after.
    const { sim, events } = stabbed({ 4: true }, { facing: 180 });
    expect(outcome(events)).toEqual(['hit']);
    run(sim, 1, guard(0, false));
    run(sim, down - 1);

    run(sim, 1, guard(0));

    expect(guardOf(sim, 0)).toEqual({ elapsed: 0, parrying });
  });

  it('is earned once by fast tapping, and not again', () => {
    const sim = duel(9);
    const open: number[] = [];

    for (let tick = 2; tick < 200; tick += 1) {
      step(sim, [guard(0, tick % 2 === 0)]);
      if (guardOf(sim, 0)?.parrying) open.push(tick);
    }

    expect(open).toEqual(Array.from({ length: 12 }, (_, at) => at + 2));
  });
});

describe('a hit past the guard', () => {
  /** A goblin stabs a Warrior who is turned `degrees` away from facing it, his guard up. */
  const turned = (degrees: number) => {
    const { sim, events } = stabbed({ 20: true }, { facing: degrees });
    return { sim, events, outcome: outcome(events) };
  };

  it.each<[number, string, number]>([
    [0, 'parried', 100],
    [75, 'parried', 100],
    [-75, 'parried', 100],
    [75.1, 'hit', 88],
    [119.9, 'hit', 88],
    [120, 'hit', 82],
    [180, 'hit', 82],
  ])('turned %s degrees away he is %s', (degrees, gives, left) => {
    const met = turned(degrees);

    expect([met.outcome, health(met.sim)]).toEqual([[gives], left]);
  });

  it('staggers him and takes his guard down', () => {
    const { sim, events } = turned(100);

    expect(ofKind(events, 'staggered')).toEqual([
      expect.objectContaining({ character: 0, by: 1, ticks: 12 }),
    ]);
    expect(guardOf(sim, 0)).toBeNull();
  });

  it('is never blocked from the rear, however wide the guard', () => {
    const stats: Character = { ...WARRIOR, guard: { arc: 360, costFactor: 1, parryStagger: 1.2 } };
    const { events } = stabbed({ 4: true }, { stats, facing: 180 });

    expect(ofKind(events, 'hit')).toEqual([expect.objectContaining({ rear: true, damage: 18 })]);
  });

  it('a hit from outside the arc ignores the guard, and from behind the damage is multiplied', async () => {
    let past = 0;
    await fc.assert(
      fc.property(between(-180, 180), between(0, 360), (degrees, arc) => {
        const off = Math.abs(degrees);
        const stats: Character = { ...WARRIOR, guard: { arc, costFactor: 1, parryStagger: 1.2 } };
        const { sim, events } = stabbed({ 4: true }, { stats, facing: degrees });
        if (Math.abs(off - arc / 2) < 1e-6 || Math.abs(off - 120) < 1e-6) return;

        const rear = off > 120;
        const covered = !rear && off < arc / 2;
        if (!covered) past += 1;
        expect(outcome(events)).toEqual([covered ? 'blocked' : 'hit']);
        expect(health(sim)).toBe(covered ? 100 : 100 - 12 * (rear ? 1.5 : 1));
        expect(energy(sim)).toBeCloseTo(covered ? 82 - WAITED - held(1) : 100 - WAITED, 9);
      }),
      { ...RUNS, numRuns: 300 },
    );
    expect(past).toBeGreaterThan(50);
  });
});

describe('a guard and an attack', () => {
  it('that was held before it is dropped for it, and comes back without a window', () => {
    const sim = duel(9);
    run(sim, 20, guard(0));

    // Free again after 57 ticks, on tick 79.
    run(sim, 1, use(0, CLEAVE));
    expect(guardOf(sim, 0)).toBeNull();
    expect(actionOf(sim, 0).kind).toBe('attack');
    run(sim, 56);
    expect(guardOf(sim, 0)).toBeNull();
    run(sim, 1);

    expect(guardOf(sim, 0)).toEqual({ elapsed: 0, parrying: false });
  });

  it.each<[number, boolean]>([
    [13, false],
    [12, true],
    [1, true],
  ])('pressed %s ticks before it is free, it opens a window: %s', (early, opens) => {
    const sim = duel(9);
    // A Cleave asked on tick 2 leaves it free on tick 59.
    play(sim, 58, { 2: [use(0, CLEAVE)], [59 - early]: [guard(0)] });

    run(sim, 1);

    expect(guardOf(sim, 0)).toEqual({ elapsed: 0, parrying: opens });
  });

  it('asked for on one tick with it: the skill', () => {
    const sim = duel(9);

    run(sim, 1, use(0, CLEAVE), guard(0));

    expect(actionOf(sim, 0).kind).toBe('attack');
    expect(guardOf(sim, 0)).toBeNull();
  });

  it('keeps a skill waiting until the guard has had its 12 ticks', () => {
    const sim = duel(9);
    run(sim, 1, guard(0));

    const events = run(sim, 20, use(0, CLEAVE), guard(0, false));

    expect(ofKind(events, 'skillStarted')).toEqual([expect.objectContaining({ tick: 14 })]);
  });

  it('pressed for a feint does not parry when it comes up, though held', () => {
    const sim = duel(9);
    run(sim, 5, use(0, CLEAVE));

    run(sim, 9, guard(0));
    expect(guardOf(sim, 0)).toBeNull();
    run(sim, 1);

    expect(guardOf(sim, 0)).toEqual({ elapsed: 0, parrying: false });
  });

  it('pressed for a feint leaves no earlier press to open a window', () => {
    const sim = duel(9);
    // A press with the skill, too late to parry with: the skill goes first.
    run(sim, 1, use(0, CLEAVE), guard(0));
    run(sim, 1, guard(0, false));

    run(sim, 10, guard(0));

    expect(guardOf(sim, 0)).toEqual({ elapsed: 0, parrying: false });
  });
});

describe('a guard and a stagger', () => {
  /**
   * The goblin's stab meets the Warrior's back and staggers him from tick 26, so that he is free on
   * tick 39. Gives the guard he has on that tick.
   */
  const stunned = (script: Readonly<Record<number, boolean>>, seconds = 0.2) => {
    const stab = { ...STAB, stagger: seconds };
    const sim = duel(1.5, { facing: 180 }, { skills: [stab] });
    const commands = Object.fromEntries(
      Object.entries(script).map(([tick, up]) => [tick, [guard(0, up)]]),
    );
    commands[2] = [...(commands[2] ?? []), use(1, stab)];
    const free = 27 + Math.round(seconds * 60);
    play(sim, free - 1, commands);
    expect(actionOf(sim, 0).kind).toBe('stagger');
    expect(guardOf(sim, 0)).toBeNull();
    run(sim, 1, ...(commands[free] ?? []));
    return guardOf(sim, 0);
  };
  const blocking = { elapsed: 0, parrying: false };
  const parrying = { elapsed: 0, parrying: true };

  it('is taken down by it, and a button held through it gives no window', () => {
    expect(stunned({ 4: true })).toEqual(blocking);
  });

  it('cannot be raised in it: a tap is lost', () => {
    expect(stunned({ 30: true, 31: false })).toBeNull();
  });

  it('pressed in it and held comes up at its end, with a window if the press is fresh', () => {
    expect(stunned({ 27: true })).toEqual(parrying);
    expect(stunned({ 30: true }, 1)).toEqual(blocking);
    expect(stunned({ 75: true }, 1)).toEqual(parrying);
  });

  it('pressed on the tick it ends is up at once, with its window', () => {
    expect(stunned({ 39: true })).toEqual(parrying);
  });

  it('pressed again after one that was taken down too lately has no window', () => {
    expect(stunned({ 4: true, 27: false, 28: true })).toEqual(blocking);
  });
});

describe('a guard and a dodge', () => {
  it('that was held is dropped for it, and comes back without a window', () => {
    const sim = duel(9);
    run(sim, 20, guard(0));

    run(sim, 1, dodge(0));
    expect([guardOf(sim, 0), actionOf(sim, 0).kind]).toEqual([null, 'dodge']);
    run(sim, 26);
    expect(guardOf(sim, 0)).toBeNull();
    run(sim, 1);

    expect(guardOf(sim, 0)).toEqual({ elapsed: 0, parrying: false });
  });

  it('wins over a guard raised on the same tick', () => {
    const sim = duel(9);

    run(sim, 1, guard(0), dodge(0));

    expect([guardOf(sim, 0), actionOf(sim, 0).kind]).toEqual([null, 'dodge']);
  });
});

describe('two attackers on one tick', () => {
  /**
   * A Warrior facing +x between a goblin ahead and another at `second`, both stabbing. `order` says
   * who is listed where.
   */
  function crowd(second: { x: number; z: number }, left: number, raised: number, flip = false) {
    const warrior = placed({ stats: { ...WARRIOR, energy: left } });
    const ahead = placed({ stats: GOBLIN, x: 1.4, z: 0.3, facing: 180 });
    const other = placed({ stats: GOBLIN, ...second, facing: second.x > 0 ? 180 : 0 });
    const sim: Sim = fight(flip ? [warrior, other, ahead] : [warrior, ahead, other]);
    step(sim);
    const events = play(sim, HIT, {
      [ASKED]: [use(1, STAB), use(2, STAB), aim(1, 0, 0), aim(2, 0, 0)],
      [raised]: [guard(0)],
    });
    return { sim, events };
  }

  it('are both parried: a parry does not use up the window', () => {
    const { sim, events } = crowd({ x: 1.4, z: -0.6 }, 100, HIT - 6);

    expect(outcome(events)).toEqual(['parried', 'parried']);
    expect([fighter(sim, 1).action, fighter(sim, 2).action]).toEqual(['stagger', 'stagger']);
    expect(health(sim)).toBe(100);
  });

  it('are each judged by where they stand: one parried, one from behind', () => {
    const { sim, events } = crowd({ x: -1.4, z: 0 }, 100, HIT - 6);

    expect(outcome(events).sort()).toEqual(['hit', 'parried']);
    expect(health(sim)).toBe(82);
    expect(sim.characters.map(({ id }) => fighter(sim, id).action)).toEqual([
      'stagger',
      'stagger',
      'attack',
    ]);
  });

  it('are both blocked by a guard that the first empties: it breaks once', () => {
    for (const flip of [false, true]) {
      const { sim, events } = crowd({ x: 1.4, z: -0.6 }, 18, 4, flip);

      expect(outcome(events)).toEqual(['guardBroken', 'blocked']);
      expect(ofKind(events, 'blocked')).toEqual([expect.objectContaining({ energy: 0 })]);
      expect(ofKind(events, 'staggered')).toHaveLength(1);
      expect([health(sim), energy(sim)]).toEqual([100, 0]);
    }
  });

  it('break it with the second when the first leaves a little', () => {
    const { sim, events } = crowd({ x: 1.4, z: -0.6 }, 30, 4);

    expect(outcome(events)).toEqual(['blocked', 'guardBroken']);
    expect([health(sim), energy(sim)]).toEqual([100, 0]);
  });

  it('give the death to the one whose blow did the harm, not to one that was blocked', () => {
    const warrior = placed({ stats: { ...WARRIOR, health: 5 } });
    const ahead = placed({ stats: GOBLIN, x: 1.4, facing: 180 });
    const behind = placed({ stats: GOBLIN, x: -1.4, facing: 0 });
    const sim = fight([warrior, ahead, behind]);
    step(sim);

    const events = play(sim, HIT, { [ASKED]: [use(1, STAB), use(2, STAB)], 4: [guard(0)] });

    expect(ofKind(events, 'died')).toEqual([expect.objectContaining({ character: 0, by: 2 })]);
    expect(guardOf(sim, 0)).toBeNull();
  });
});

it('lets the guard of one that dies come down', () => {
  const { sim } = stabbed({ 20: true }, { stats: { ...WARRIOR, health: 1 }, facing: 180 });

  expect(guardOf(sim, 0)).toBeNull();
  expect(actionOf(sim, 0).kind).toBe('dead');
  run(sim, 5, guard(0, false), move(0, 1, 0));
  run(sim, 5, guard(0));
  expect(guardOf(sim, 0)).toBeNull();
});
