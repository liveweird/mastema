// The dodge: how far and which way, what it costs, when it can start and when no hit lands.
import type { Character, Skill } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { actionOf, attackOf, dodgeOf, type Sim, step } from '../../src';
import { FakeWorld } from '../../src/testing/fake-world';
import { between, RUNS } from '../fixtures';
import { ARENA, block, distanceTo, inTheWay } from '../walks';
import {
  aim,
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

const place = (sim: Sim, id = 0) => {
  const { x, z } = sim.characters[id]?.position ?? { x: NaN, z: NaN };
  return { x, z };
};
const facing = (sim: Sim, id = 0) => ({ ...sim.characters[id]?.facing });
const noise = (sim: Sim, id = 0) => sim.characters[id]?.noise;

/** The Warrior alone at the origin, facing +x. */
const alone = (stats: Character = WARRIOR, world?: FakeWorld) => fight([placed({ stats })], world);

/** The dodge of content that goes nowhere, so that a dodger stays in the area of a blow. */
const ROOTED: Character = { ...WARRIOR, dodge: { ...WARRIOR.dodge, distance: 0 } };

describe('a dodge', () => {
  it('covers 3 m in 18 ticks the way it moves, and then recovers for 9', () => {
    const sim = alone();
    const at: number[] = [];

    for (let elapsed = 0; elapsed < 27; elapsed += 1) {
      step(sim, elapsed === 0 ? [move(0, 0, 1), dodge(0)] : []);
      at.push(place(sim).z);
      expect(place(sim).x).toBe(0);
      expect(dodgeOf(sim, 0), `tick ${String(elapsed)}`).toEqual({
        direction: { x: 0, z: 1 },
        elapsed,
        progress: Math.min(1, (elapsed + 1) / 18),
        invulnerable: elapsed < 15,
        ticks: { move: 18, invulnerable: 15, recovery: 9 },
      });
      expect(actionOf(sim, 0)).toEqual({
        kind: 'dodge',
        phase: elapsed < 18 ? 'active' : 'recovery',
        skill: null,
      });
      expect(noise(sim)).toBe(elapsed < 18 ? 12 : 0);
    }

    at.forEach((z, elapsed) => {
      expect(z).toBeCloseTo((3 * Math.min(18, elapsed + 1)) / 18, 12);
    });
    // Still holding the way it moves, it walks on from the next tick.
    step(sim);
    expect(dodgeOf(sim, 0)).toBeNull();
    expect(actionOf(sim, 0).kind).toBe('free');
    expect(place(sim).z).toBeCloseTo(3.05, 12);
  });

  it('tells that it began, with the character and the place', () => {
    const sim = alone();

    expect(run(sim, 30, dodge(0))).toEqual([
      { kind: 'dodged', character: 0, at: { x: 0, y: 0, z: 0 }, tick: 1 },
    ]);
  });

  it.each<[Character, number]>([
    [WARRIOR, 3],
    [GOBLIN, 2.5],
  ])('%#: goes backwards when standing', (stats, distance) => {
    const sim = fight([placed({ stats, facing: 90 })]);

    run(sim, 40, dodge(0));

    expect(place(sim).x).toBeCloseTo(0, 12);
    expect(place(sim).z).toBeCloseTo(-distance, 12);
  });

  it('keeps the way it was begun, whatever the keys say', () => {
    const sim = alone();
    run(sim, 1, move(0, 1, 0), dodge(0));

    run(sim, 17, move(0, 0, 1));

    expect(place(sim).z).toBe(0);
    expect(place(sim).x).toBeCloseTo(3, 12);
  });

  it('keeps the facing until it is over, and then turns again', () => {
    const sim = alone();
    run(sim, 1, dodge(0), aim(0, 0, 9));

    run(sim, 26);
    expect(facing(sim)).toEqual({ x: 1, z: 0 });
    run(sim, 1);

    expect(facing(sim).z).toBeGreaterThan(0);
  });

  it('costs 25 energy as it starts, and is refused to one with less', () => {
    const short = alone({ ...WARRIOR, energy: 24 });
    const enough = alone({ ...WARRIOR, energy: 25 });

    expect(run(short, 1, dodge(0))).toEqual([
      {
        kind: 'refused',
        character: 0,
        skill: null,
        reason: 'energy',
        at: { x: 0, y: 0, z: 0 },
        tick: 1,
      },
    ]);
    run(short, 30);
    expect([energy(short), place(short).x]).toEqual([24, 0]);
    run(enough, 1, dodge(0));
    expect([energy(enough), actionOf(enough, 0).kind]).toEqual([0, 'dodge']);
  });

  it('staggers one who is hit in its recovery, and frees nobody sooner', () => {
    const sim = duel(1.5, { stats: ROOTED });
    // The stab hits on tick 26, 18 ticks into a dodge begun on tick 8.
    const events = play(sim, 26, { 2: [use(1, STAB)], 8: [dodge(0)] });

    expect(ofKind(events, 'staggered')).toEqual([expect.objectContaining({ ticks: 12 })]);
    expect(fighter(sim, 0)).toMatchObject({ action: 'stagger', until: 39 });
    const long = duel(1.5, { stats: ROOTED }, { skills: [{ ...STAB, stagger: 0.05 }] });
    play(long, 26, { 2: [use(1, STAB)], 8: [dodge(0)] });
    expect(fighter(long, 0)).toMatchObject({ action: 'stagger', until: 35 });
  });
});

describe('a dodge and the world', () => {
  it('slides along a wall', () => {
    const sim = alone(WARRIOR, new FakeWorld([block(-5, 5, 1, 2)]));

    run(sim, 27, move(0, 1, 1), dodge(0));

    expect(place(sim).z).toBeCloseTo(1 - 0.41, 9);
    expect(place(sim).x).toBeGreaterThan(1.9);
  });

  it('does not pass a thin wall, nor a body', () => {
    const walled = alone(WARRIOR, new FakeWorld([block(1, 1.05, -5, 5)]));
    run(walled, 27, move(0, 1, 0), dodge(0));
    expect(place(walled).x).toBeCloseTo(1 - 0.41, 9);

    const met = duel(1.5);
    run(met, 27, move(0, 1, 0), dodge(0));
    expect(place(met).x).toBeCloseTo(1.5 - 0.71, 9);
    expect(place(met, 1)).toEqual({ x: 1.5, z: 0 });
  });

  it('ends at a body that it goes straight at, and slides past one further to the side', () => {
    const beside = (degrees: number) => {
      const sim = duel(1);
      const way = (degrees * Math.PI) / 180;
      run(sim, 27, move(0, Math.cos(way), Math.sin(way)), dodge(0));
      return place(sim);
    };

    // A little off its middle is still straight at it: he does not come out behind.
    for (const degrees of [0, 5, 15, 25])
      expect(beside(degrees).x, String(degrees)).toBeLessThan(1);
    // At 60 degrees he gets away to the side.
    expect(beside(60).z).toBeGreaterThan(2);
    // A step slides round it as before.
    const walked = duel(1);
    run(walked, 120, move(0, Math.cos(0.1), Math.sin(0.1)));
    expect(place(walked).x).toBeGreaterThan(1.5);
  });

  it('a dodge never passes a wall or another body, and goes no further than it may', async () => {
    let met = 0;
    const spot = fc.record({ x: between(-4.4, 4.4), z: between(-3.4, 3.4) });
    const clear = (at: { x: number; z: number }) =>
      inTheWay(ARENA.boxes, WARRIOR.height).every(
        (box) => distanceTo(box, { ...at, y: 0 }) > WARRIOR.radius + 0.02,
      );
    await fc.assert(
      fc.property(
        spot.filter(clear),
        between(0, 360),
        between(0.75, 3),
        between(0, 360),
        (from, degrees, far, around) => {
          const way = (degrees * Math.PI) / 180;
          const other = {
            x: from.x + far * Math.cos((around * Math.PI) / 180),
            z: from.z + far * Math.sin((around * Math.PI) / 180),
          };
          fc.pre(clear(other));
          const sim = fight(
            [placed(from), placed({ stats: GOBLIN, ...other })],
            new FakeWorld(ARENA.boxes),
          );
          for (let tick = 0; tick < 18; tick += 1) {
            const before = place(sim);
            step(sim, tick === 0 ? [move(0, Math.cos(way), Math.sin(way)), dodge(0)] : []);
            const after = place(sim);
            const moved = Math.hypot(after.x - before.x, after.z - before.z);
            expect(moved).toBeLessThanOrEqual(3 / 18 + 1e-9);
            if (moved < 3 / 18 - 1e-6) met += 1;
            for (const box of inTheWay(ARENA.boxes, WARRIOR.height)) {
              expect(distanceTo(box, { ...after, y: 0 })).toBeGreaterThan(0.4 + 0.01 - 1e-6);
            }
            expect(Math.hypot(after.x - other.x, after.z - other.z)).toBeGreaterThan(0.71 - 1e-6);
          }
        },
      ),
      { ...RUNS, numRuns: 300 },
    );
    expect(met).toBeGreaterThan(100);
  });
});

describe('a hit on a dodger', () => {
  /** A stab that can hit on one tick only. */
  const jab: Skill = { ...STAB, active: 1 / 60 };

  /** A goblin's jab, which hits on tick 26, on a Warrior who dodges on `begun` and stays. */
  const stabbed = (begun: number) => {
    const sim = duel(1.5, { stats: ROOTED }, { skills: [jab] });
    const events = play(sim, 30, { 2: [use(1, jab)], [begun]: [dodge(0)] });
    return { sim, hits: ofKind(events, 'hit').length, events };
  };

  it.each<[string, number, number]>([
    ['on the tick of the hit', 26, 0],
    ['14 ticks before it', 12, 0],
    ['15 ticks before it', 11, 1],
    ['a tick too late', 27, 1],
  ])('%s: the dodge begun then lets through %s', (_when, begun, hits) => {
    expect(stabbed(begun).hits).toBe(hits);
  });

  it('a hit on a dodger in the invulnerable ticks does nothing', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 12, max: 26 }), (begun) => {
        const { sim, events } = stabbed(begun);

        expect(events.map(({ kind }) => kind)).not.toContain('hit');
        expect(events.map(({ kind }) => kind)).not.toContain('staggered');
        expect([health(sim), energy(sim)]).toEqual([100, 75]);
        expect(fighter(sim, 1).struck).toEqual([]);
      }),
      RUNS,
    );
  });

  it('comes all the same when the blow is still there as the invulnerability ends', () => {
    const long = { ...STAB, active: 0.5 };
    const sim = duel(1.5, { stats: ROOTED }, { skills: [long] });

    const events = play(sim, 60, { 2: [use(1, long)], 20: [dodge(0)] });

    expect(ofKind(events, 'hit').map(({ tick }) => tick)).toEqual([35]);
  });

  it('is escaped by getting out of the way', () => {
    const sim = duel(1.5);

    const events = play(sim, 60, { 2: [use(1, STAB)], 10: [dodge(0)] });

    expect(ofKind(events, 'hit')).toEqual([]);
    expect(place(sim).x).toBeCloseTo(-3, 12);
  });
});

describe('a dodge out of an attack', () => {
  it('drops an uncommitted windup and costs only itself', () => {
    const sim = duel(9);
    run(sim, 10, use(0, CLEAVE));

    const events = run(sim, 1, dodge(0));

    expect(events.map(({ kind }) => kind)).toEqual(['dodged']);
    expect(attackOf(sim, 0)).toBeNull();
    expect(energy(sim)).toBe(75);
    expect(fighter(sim, 0).readyAt).toEqual([0, 0, 0]);
    expect(ofKind(run(sim, 100), 'hit')).toEqual([]);
  });

  it('can be made up to the tick before commitment, and waits after it', () => {
    for (const [after, at] of [
      [15, 17],
      [16, undefined],
    ] as const) {
      const sim = duel(9);
      run(sim, after, use(0, CLEAVE));

      const events = run(sim, 1, dodge(0));

      expect(ofKind(events, 'dodged')[0]?.tick, `after ${String(after)}`).toBe(at);
    }
  });

  it('does not feint, though the guard is raised on the same tick', () => {
    const sim = duel(9);
    run(sim, 5, use(0, SMASH));

    const events = run(sim, 1, guard(0), dodge(0));

    expect(events.map(({ kind }) => kind)).toEqual(['dodged']);
    expect(energy(sim)).toBe(75);
  });

  it('leaves the attack to go on when it cannot be paid for', () => {
    const sim = duel(9, { stats: { ...WARRIOR, energy: 20 } });
    run(sim, 5, use(0, CLEAVE));

    expect(run(sim, 1, dodge(0))).toEqual([expect.objectContaining({ kind: 'refused' })]);
    expect(actionOf(sim, 0).kind).toBe('attack');
  });
});

describe('a dodge from the guard', () => {
  it('starts at once when the guard has been up for 12 ticks, and else waits for that', () => {
    for (const [up, at] of [
      [30, 32],
      [3, 14],
    ] as const) {
      const sim = duel(9);
      run(sim, up, guard(0));

      const events = run(sim, 20, dodge(0));

      expect(ofKind(events, 'dodged')[0]?.tick, `up ${String(up)}`).toBe(at);
    }
  });

  it('that cannot be paid for leaves the guard up', () => {
    const sim = duel(9, { stats: { ...WARRIOR, energy: 20 } });
    run(sim, 30, guard(0));

    run(sim, 1, dodge(0));

    expect(actionOf(sim, 0).kind).toBe('guard');
  });
});

describe('a blow with a long reach of time on a dodger who was struck', () => {
  it('does not strike twice, though the dodge comes after the first', () => {
    const long: Skill = { ...STAB, active: 1, stagger: 0 };
    const sim = duel(1.5, { stats: ROOTED }, { skills: [long] });

    const events = play(sim, 90, { 2: [use(1, long)], 30: [dodge(0)] });

    expect(ofKind(events, 'hit').map(({ tick }) => tick)).toEqual([26]);
  });
});
