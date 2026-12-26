// Edges and falls (ADR 0009, decisions 15 to 18): a dodge and a leap go over an edge, what has
// nothing under it falls straight down, and the landing hurts by its depth.
import type { Character } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  actionOf,
  awareness,
  type Box,
  type CharacterSpawn,
  CLEARANCE,
  type Command,
  createSim,
  describeCombat,
  dodgeOf,
  hashSim,
  type IWorldQuery,
  recall,
  type Sim,
  type SimEvent,
  step,
  STEP,
  type SweepHit,
  vitalsOf,
} from '../../src';
import { stagger } from '../../src/combat/actions';
import { createRng, type Rng } from '../../src/rng';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { effect, EFFECTS } from '../effects/fixtures';
import { source } from '../fixtures';
import { block, distanceTo, slab } from '../walks';
import {
  aim,
  BASH,
  dodge,
  GOBLIN,
  guard,
  LUNGE,
  move,
  ofKind,
  placed,
  type Placed,
  play,
  RULES,
  run,
  STAB,
  use,
  WARRIOR,
} from './fixtures';

/** The goblin's and the Warrior's body and those of the two orcs, as content gives them. */
const ORC_WARRIOR: Character = {
  ...WARRIOR,
  id: 'orc-warrior',
  radius: 0.45,
  height: 1.9,
  dodge: { ...WARRIOR.dodge, distance: 2 },
};

/** How high its feet start. */
type Start = Placed & { readonly y?: number };

function at({ y = 0, ...rest }: Start = {}): CharacterSpawn {
  const spawn = placed(rest);
  return { ...spawn, position: { ...spawn.position, y } };
}

interface Options {
  readonly lights?: Parameters<typeof createSim>[0]['lights'];
  readonly boxes?: readonly Box[];
  readonly rules?: typeof RULES;
}

function simOf(
  world: IWorldQuery,
  characters: CharacterSpawn[],
  { lights = [], boxes, rules = RULES }: Options = {},
): Sim {
  return createSim({ seed: 1, world, ...(boxes && { boxes }), lights, rules, characters });
}

/** A floor at 0 with a platform of this height that ends at x = 0. */
const platform = (height: number): Box[] => [
  slab(-30, 30, -10, 10, 0),
  block(-10, 0, -10, 10, height),
];

/** A floor at 0 with a pit of 2 m between x = 0 and `width`. */
const pit = (width: number): Box[] => [
  slab(-10, width + 10, -10, 10, -2),
  { centre: { x: -5, y: -1, z: 0 }, size: { x: 10, y: 2, z: 20 } },
  { centre: { x: width + 5, y: -1, z: 0 }, size: { x: 10, y: 2, z: 20 } },
];

/** One who stands a metre before the edge of a platform, facing it, and dodges over it. */
function offPlatform(height: number, rest: Start = {}): Sim {
  return simOf(new FakeWorld(platform(height)), [at({ x: -1, y: height, ...rest })]);
}

const OVER: Command[] = [move(0, 1, 0), dodge(0)];

/** Dodges the way it is told and stands from the next tick on, so that it stays where it comes to. */
function over(sim: Sim, ticks: number): ReturnType<typeof run> {
  return [...run(sim, 1, ...OVER), ...run(sim, ticks - 1, move(0, 0, 0))];
}

const where = (sim: Sim, id = 0) => ({ ...(sim.characters[id]?.position ?? expect.fail()) });
const falling = (sim: Sim, id = 0): boolean => describeCombat(sim, id).action === 'fall';
const health = (sim: Sim, id = 0): number => describeCombat(sim, id).health;

/** Runs a dodge off a platform to its landing, and gives the two ticks and the events. */
function drop(height: number, rest: Start = {}) {
  const sim = offPlatform(height, rest);
  const events = over(sim, 240);
  const [fell] = ofKind(events, 'fell');
  const [landed] = ofKind(events, 'landed');
  return { sim, events, fell, landed };
}

/** Steps until this one falls. */
function untilFalling(sim: Sim, commands: Command[], id = 0): void {
  step(sim, commands);
  for (let tick = 0; tick < 60 && !falling(sim, id); tick += 1) step(sim);
  expect(falling(sim, id)).toBe(true);
}

const hit: SweepHit = { fraction: 0, normalX: 0, normalZ: 0 };

/** Whether nothing solid is where its body is, as the movement sweeps it. */
function inNoBox(world: IWorldQuery, sim: Sim, id = 0): boolean {
  const { stats, position } = sim.characters[id] ?? expect.fail();
  const swept = { radius: stats.radius + CLEARANCE, height: stats.height };
  return !world.sweep(swept, position, position, hit);
}

describe('at an edge', () => {
  it('a walk stops and a dodge goes over it', () => {
    const walked = offPlatform(3);
    const events = run(walked, 120, move(0, 1, 0));
    expect(where(walked).x).toBeLessThanOrEqual(1e-9);
    expect(where(walked).y).toBe(3);
    expect(ofKind(events, 'fell')).toEqual([]);

    const { sim } = drop(3);
    expect(where(sim).y).toBe(0);
    // Clear of what he left, by the clearance, and no further than the first place where he is.
    expect(where(sim).x).toBeGreaterThan(WARRIOR.radius + CLEARANCE);
    expect(where(sim).x).toBeLessThanOrEqual(WARRIOR.radius + 2 * CLEARANCE + 1e-9);
  });

  it('a leap goes over it too, and the blow that it was is dropped', () => {
    const sim = simOf(new FakeWorld(platform(3)), [at({ stats: GOBLIN, x: -0.3, y: 3 })]);

    const events = run(sim, 240, use(0, LUNGE));

    expect(ofKind(events, 'fell')).toHaveLength(1);
    expect(where(sim).y).toBe(0);
    // Paid for, though it struck nothing.
    expect(ofKind(events, 'committed')).toHaveLength(1);
    expect(describeCombat(sim, 0).skill).toBe(-1);
  });

  it('a dodge that ends on the rim leaves one who can walk back', () => {
    // It ends 0.2 m beyond the edge: the disc still holds.
    const sim = simOf(new FakeWorld(platform(3)), [at({ x: -2.8, y: 3 })]);

    const events = over(sim, 40);

    expect(ofKind(events, 'fell')).toEqual([]);
    expect(where(sim).x).toBeCloseTo(0.2, 9);
    expect(where(sim).y).toBe(3);

    run(sim, 30, move(0, -1, 0));
    expect(where(sim).x).toBeLessThan(0);
    expect(where(sim).y).toBe(3);
  });

  /** One who stands 0.001 m further on at each start, so that no tick falls at a chance place. */
  const starts = Array.from({ length: 200 }, (_, index) => -0.6 - index / 1000);

  it.each([
    ['the goblin', GOBLIN],
    ['the Warrior', WARRIOR],
    ['the orc warrior', ORC_WARRIOR],
  ])('a dodge of %s over a pit 1 m wide does not reach the other side', (_, stats) => {
    const world = new FakeWorld(pit(1));
    for (const x of starts) {
      const sim = simOf(world, [at({ stats, x })]);

      over(sim, 90);

      const { x: ended, y } = where(sim);
      if (y !== -2 || ended > 1)
        expect.fail(`from ${String(x)}: at ${String(ended)}, ${String(y)}`);
    }
  });

  it('a leap over a pit 1 m wide does not reach the other side', () => {
    const world = new FakeWorld(pit(1));
    for (const x of starts) {
      const sim = simOf(world, [at({ stats: GOBLIN, x: x + 0.4 })]);

      run(sim, 120, use(0, LUNGE));

      const { x: ended, y } = where(sim);
      if (y !== -2 || ended > 1)
        expect.fail(`from ${String(x)}: at ${String(ended)}, ${String(y)}`);
    }
  });

  // A body wider than a pit is never over nothing: it is carried across.
  it('a body wider than a pit goes over it', () => {
    const brute = { ...WARRIOR, radius: 0.55, height: 2.1 };
    const sim = simOf(new FakeWorld(pit(1)), [at({ stats: brute, x: -1 })]);

    const events = over(sim, 60);

    expect(ofKind(events, 'fell')).toEqual([]);
    expect(where(sim).x).toBeCloseTo(2, 9);
    expect(where(sim).y).toBe(0);
  });

  it('over nothing at all, a fall ends at the lowest top of the room', () => {
    // The floor below lies elsewhere.
    const boxes = [slab(-10, 0, -10, 10, 3), slab(20, 30, -10, 10, -2)];
    const sim = simOf(new FakeWorld(boxes), [at({ x: -1, y: 3 })], { boxes });
    expect((sim as RunningSim).bottom).toBe(-2);

    over(sim, 240);

    expect(where(sim).y).toBe(-2);
  });

  it.each([
    [[slab(0, 1, 0, 1, 3)], 0],
    [[slab(0, 1, 0, 1, -0.5), slab(0, 1, 0, 1, 2)], -0.5],
  ])('takes for the bottom of a room its lowest top, or 0 if that is higher', (boxes, bottom) => {
    const sim = simOf(new FakeWorld(boxes), [], { boxes });

    expect((sim as RunningSim).bottom).toBe(bottom);
  });
});

describe('a fall', () => {
  it('of 3 m takes 33 ticks and costs 30 health', () => {
    const sim = offPlatform(3);
    untilFalling(sim, OVER);
    const began = sim.tick;

    for (let fallen = 1; fallen < 33; fallen += 1) {
      step(sim);
      // Half the gravity times the square of the time, worked out anew on each tick.
      expect(where(sim).y).toBe(3 - (20 * fallen * fallen) / 7200);
      expect(falling(sim)).toBe(true);
      expect(health(sim)).toBe(100);
    }
    step(sim);

    expect(sim.tick).toBe(began + 33);
    expect(where(sim).y).toBe(0);
    expect(health(sim)).toBe(70);
    expect(ofKind(sim.events, 'landed')).toMatchObject([{ character: 0, damage: 30, hard: true }]);
    expect(ofKind(sim.events, 'staggered')).toMatchObject([{ character: 0, by: null, ticks: 24 }]);
    expect(vitalsOf(sim, 0).left).toBe(25);
    run(sim, 24);
    expect(actionOf(sim, 0).kind).toBe('stagger');
    step(sim);
    expect(actionOf(sim, 0).kind).toBe('free');
  });

  it('shows how long it still lasts', () => {
    const sim = offPlatform(3);
    untilFalling(sim, OVER);

    expect(vitalsOf(sim, 0)).toMatchObject({ elapsed: 0, left: 33 });
    run(sim, 10);
    expect(vitalsOf(sim, 0)).toMatchObject({ elapsed: 10, left: 23 });
  });

  it.each([0.8, 1])('of %s m costs nothing and does not stagger', (height) => {
    const { sim, events, landed } = drop(height);

    expect(landed).toMatchObject({ damage: 0, hard: false });
    expect(ofKind(events, 'staggered')).toEqual([]);
    expect(health(sim)).toBe(100);
  });

  // 1.3 less 0.3 comes to a hair over 1 in binary, and that is no harm.
  it('of 1 m from a floor that is not at 0 costs nothing either', () => {
    // 2.2 less 1.2 is a hair over 1.
    const boxes = [slab(-30, 30, -10, 10, 1.2), block(-10, 0, -10, 10, 2.2)];
    const sim = simOf(new FakeWorld(boxes), [at({ x: -1, y: 2.2 })]);

    const events = over(sim, 120);

    expect(ofKind(events, 'landed')).toMatchObject([{ damage: 0, hard: false }]);
    expect(health(sim)).toBe(100);
  });

  // 1.1 less 0.7 is a hair over the 0.4 m that 12 ticks take.
  it('takes no tick more for a hair of rounding', () => {
    const boxes = [slab(-30, 30, -10, 10, 0.7), block(-10, 0, -10, 10, 1.1)];
    const sim = simOf(new FakeWorld(boxes), [at({ x: -1, y: 1.1 })]);

    const events = over(sim, 60);

    const [fell] = ofKind(events, 'fell');
    const [landed] = ofKind(events, 'landed');
    expect((landed?.tick ?? 0) - (fell?.tick ?? 0)).toBe(12);
  });

  it('takes no health once the fight is over, as harm over time takes none', () => {
    const sim = simOf(new FakeWorld(platform(3)), [
      at({ x: -1, y: 3 }),
      at({ stats: GOBLIN, x: -8, y: 3 }),
    ]);
    const running = sim as RunningSim;
    const [warrior, goblin] = running.combat;
    if (!warrior || !goblin) throw new Error('There are two');
    goblin.health = 0;
    run(sim, 2);
    // Less than the fall would take.
    warrior.health = 10;

    const events = over(sim, 80);

    expect(ofKind(events, 'landed')).toMatchObject([{ damage: 0, hard: true }]);
    expect(ofKind(events, 'died')).toEqual([]);
    expect(ofKind(events, 'staggered')).toHaveLength(1);
    expect(health(sim)).toBe(10);
  });

  it('costs the more, the deeper it is', () => {
    const cost = [1.25, 2, 3, 5].map((height) => 100 - health(drop(height).sim));

    expect(cost).toEqual([3.75, 15, 30, 60]);
  });

  it.each([
    [0.75, 17],
    [2, 27],
    [3, 33],
    [5, 43],
  ])('of %s m takes %s ticks', (height, ticks) => {
    const { fell, landed } = drop(height);

    expect((landed?.tick ?? 0) - (fell?.tick ?? 0)).toBe(ticks);
  });

  it('ends the dodge, and the time in which no blow lands', () => {
    const sim = offPlatform(3);
    untilFalling(sim, OVER);

    expect(dodgeOf(sim, 0)).toBeNull();
    expect(actionOf(sim, 0)).toEqual({ kind: 'fall', phase: null, skill: null });
  });

  it('lets one who falls turn, move, guard and strike nothing', () => {
    const lights = [{ source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: 0 }];
    const sim = simOf(new FakeWorld(platform(5)), [at({ x: -1, y: 5 })], { lights });
    untilFalling(sim, OVER);
    const before = where(sim);
    const facing = { ...sim.characters[0]?.facing };
    const events: SimEvent[] = [];
    const orders: Command[][] = [
      [move(0, 0, 1), aim(0, -10, 0)],
      [use(0, BASH)],
      [guard(0)],
      [dodge(0)],
      [{ kind: 'interact', character: 0 }],
      [{ kind: 'throw', character: 0 }],
      [{ kind: 'drop', character: 0 }],
    ];

    for (let tick = 0; tick < 42; tick += 1) {
      step(sim, orders[tick] ?? []);
      events.push(...sim.events);
      expect(falling(sim)).toBe(true);
      expect({ ...where(sim), y: 0 }).toEqual({ ...before, y: 0 });
      expect(sim.characters[0]?.facing).toEqual(facing);
      expect(describeCombat(sim, 0).guard.up).toBe(false);
      expect((sim as RunningSim).lights[0]?.carriedBy).toBe(0);
    }
    // Nothing begins. That the torch bars the guard he is told, as at any time.
    expect(events.filter(({ kind }) => kind !== 'noticed')).toMatchObject([
      { kind: 'refused', skill: 'guard', reason: 'hands' },
    ]);

    // The torch that he would let go of he lets go of once he stands.
    const after = run(sim, 3);
    expect(ofKind(after, 'dropped')).toHaveLength(1);
    expect((sim as RunningSim).lights[0]?.position.y).toBe(RULES.combat.torch.lies);
  });

  /** A goblin who stands at the foot of a platform of 2 m, where the Warrior comes down. */
  const beneath = (skill = STAB) => {
    const sim = simOf(new FakeWorld(platform(2)), [
      at({ x: -1, y: 2, facing: 0 }),
      at({ stats: GOBLIN, x: 1.6, facing: 180, skills: [skill] }),
    ]);
    // So that he has noticed him by the time a skill with a target is used.
    step(sim);
    return sim;
  };

  it.each([
    ['a stab', STAB],
    ['a bash that interrupts', BASH],
  ])('can be hit by %s, which does not stagger him in the air', (_, skill) => {
    const sim = beneath(skill);
    // Both begin so that the blow lands while he is in the air.
    const events = play(sim, 60, { 2: [...OVER], 3: [use(1, skill)] });

    const [blow] = ofKind(events, 'hit').filter(({ character }) => character === 0);
    const [landed] = ofKind(events, 'landed');
    expect(blow?.tick).toBeGreaterThan(ofKind(events, 'fell')[0]?.tick ?? Infinity);
    expect(blow?.tick).toBeLessThan(landed?.tick ?? 0);
    // Only the landing staggers him.
    expect(ofKind(events, 'staggered').map(({ tick }) => tick)).toEqual([landed?.tick]);
    expect(health(sim)).toBe(100 - 15 - (blow?.damage ?? 0));
  });

  // One who falls could not have guarded it.
  it('takes a blow in the air as one who is staggered does: it cuts', () => {
    const cuts = { ...STAB, gives: [{ effect: 'bleeding', on: 'critical' as const }] };
    const rules = { ...RULES, effects: { ...EFFECTS, bleeding: effect('bleeding') } };
    const sim = simOf(
      new FakeWorld(platform(2)),
      [at({ x: -1, y: 2 }), at({ stats: GOBLIN, x: 1.6, facing: 180, skills: [cuts] })],
      { rules },
    );
    step(sim);

    const events = play(sim, 60, { 2: [...OVER], 3: [use(1, cuts)] });

    expect(ofKind(events, 'afflicted')).toMatchObject([{ character: 0, effect: 'bleeding' }]);
  });

  it('that takes the last health gives died by nobody, with no stagger', () => {
    const lights = [{ source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: 0 }];
    const sim = simOf(
      new FakeWorld(platform(3)),
      [at({ stats: { ...WARRIOR, health: 30 }, x: -1, y: 3 })],
      { lights },
    );

    const events = over(sim, 80);

    const [landed] = ofKind(events, 'landed');
    expect(ofKind(events, 'died')).toMatchObject([
      { character: 0, by: null, tick: landed?.tick, at: { y: 0 } },
    ]);
    expect(ofKind(events, 'staggered')).toEqual([]);
    expect(sim.characters[0]?.dead).toBe(true);
    expect(describeCombat(sim, 0).action).toBe('free');
    expect((sim as RunningSim).lights[0]).toMatchObject({ carriedBy: null, position: { y: 0.3 } });
  });

  it('goes on for one who dies in the air, and his torch goes with him', () => {
    const lights = [{ source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: 0 }];
    const sim = simOf(new FakeWorld(platform(3)), [at({ x: -1, y: 3 })], { lights });
    untilFalling(sim, OVER);
    step(sim);
    // As a blow in the air would leave him.
    const running = sim as RunningSim;
    if (running.combat[0]) running.combat[0].health = 0;
    step(sim);
    expect(sim.characters[0]?.dead).toBe(true);
    expect(where(sim).y).toBeGreaterThan(2);
    expect(running.lights[0]?.carriedBy).toBe(0);

    const events = run(sim, 40);

    expect(where(sim).y).toBe(0);
    expect(ofKind(events, 'landed')).toMatchObject([{ character: 0, damage: 0, hard: true }]);
    expect(ofKind(events, 'dropped')).toHaveLength(1);
    expect(ofKind(events, 'staggered')).toEqual([]);
    expect(running.lights[0]).toMatchObject({ carriedBy: null, position: { y: 0.3 } });
    expect(describeCombat(sim, 0).action).toBe('free');
  });

  it('keeps his torch in his hand, which comes down with him', () => {
    const lights = [{ source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: 0 }];
    const sim = simOf(new FakeWorld(platform(3)), [at({ x: -1, y: 3 })], { lights });

    over(sim, 80);

    expect((sim as RunningSim).lights[0]).toMatchObject({
      carriedBy: 0,
      position: { y: WARRIOR.carry.height },
    });
  });

  it('comes down on a light that lies there, and leaves it', () => {
    const lights = [{ source: source(), position: { x: 0.42, y: 0.3, z: 0 } }];
    const sim = simOf(new FakeWorld(platform(2)), [at({ x: -1, y: 2 })], { lights });

    over(sim, 80);

    expect(where(sim).y).toBe(0);
    expect((sim as RunningSim).lights[0]?.position).toEqual({ x: 0.42, y: 0.3, z: 0 });
  });

  it('comes to the same whoever is listed first, when two fall on one tick', () => {
    const fall = (first: 'warrior' | 'goblin') => {
      const warrior = at({ x: -1, y: 3, z: -2 });
      // His dodge is the slower, so he begins nearer the edge: both begin to fall on one tick.
      const goblin = at({ stats: GOBLIN, x: -0.9, y: 3, z: 2 });
      const characters = first === 'warrior' ? [warrior, goblin] : [goblin, warrior];
      const sim = simOf(new FakeWorld(platform(3)), characters);
      const him = first === 'warrior' ? 0 : 1;
      const fell: number[] = [];
      const seen = Array.from({ length: 80 }, (_, tick) => {
        step(
          sim,
          tick === 0 ? [move(him, 1, 0), dodge(him), move(1 - him, 1, 0), dodge(1 - him)] : [],
        );
        fell.push(...ofKind(sim.events, 'fell').map(() => sim.tick));
        return [him, 1 - him].map((id) => ({ ...where(sim, id), health: health(sim, id) }));
      });
      return { fell, seen };
    };

    const one = fall('warrior');

    expect(fall('goblin')).toEqual(one);
    expect(one.fell).toHaveLength(2);
    expect(one.fell[0]).toBe(one.fell[1]);
    expect(one.seen.at(-1)?.map(({ y, health: left }) => [y, left])).toEqual([
      [0, 70],
      [0, 30],
    ]);
  });

  // Falling is that tick's move: who holds his way does not walk on until the next.
  it('is the move of the tick on which it ends', () => {
    const sim = offPlatform(0.8);
    untilFalling(sim, OVER);
    let before = where(sim);
    while (falling(sim)) {
      before = where(sim);
      step(sim, [move(0, 1, 0)]);
    }

    expect(where(sim)).toEqual({ ...before, y: 0 });
    step(sim);
    expect(where(sim).x).toBeGreaterThan(before.x);
  });

  it('shows to one who sees it as a stagger', () => {
    const sim = simOf(new FakeWorld(platform(5)), [
      at({ x: -1, y: 5 }),
      at({ stats: GOBLIN, x: 5, facing: 180 }),
    ]);
    untilFalling(sim, OVER);
    const seen: string[] = [];
    while (falling(sim)) {
      seen.push(recall(sim, 1, 0).action);
      step(sim);
    }

    expect(seen.at(-1)).toBe('stagger');
  });

  it('is in the hash', () => {
    const [a, b] = [offPlatform(3), offPlatform(3)];
    untilFalling(a, OVER);
    untilFalling(b, OVER);
    expect(hashSim(a)).toBe(hashSim(b));

    const fighter = (b as RunningSim).combat[0];
    if (fighter) fighter.fall.from += 0.001;

    expect(hashSim(a)).not.toBe(hashSim(b));
  });
});

describe('to an ally who sees it', () => {
  /** A goblin on a platform, another below who sees him, and the Warrior behind that one. */
  const seen = () => {
    const sim = simOf(new FakeWorld(platform(3)), [
      at({ stats: GOBLIN, x: -1, y: 3 }),
      at({ stats: GOBLIN, x: 5, facing: 180 }),
      at({ x: 20 }),
    ]);
    run(sim, 30);
    return sim;
  };

  it('a fall is no sign of a fight, nor is the stagger of its landing', () => {
    const sim = seen();
    const stages = new Set<string>();

    for (let tick = 0; tick < 100; tick += 1) {
      step(sim, tick === 0 ? [move(0, 1, 0), dodge(0)] : [move(0, 0, 0)]);
      stages.add(awareness(sim, 1, 2).stage);
    }

    expect(where(sim).y).toBe(0);
    expect(health(sim)).toBeGreaterThan(0);
    expect(stages).toEqual(new Set(['unaware']));
  });

  it('a blow that staggers him is one, also after he has landed', () => {
    const sim = seen();
    over(sim, 100);
    const running = sim as RunningSim;
    const [faller] = running.characters;
    if (!faller || !running.rules) throw new Error('There is a goblin, and rules');

    stagger(running, faller, running.rules, 30, 2);
    run(sim, 2);

    expect(awareness(sim, 1, 2).stage).toBe('suspicious');
  });
});

describe('a landing', () => {
  const deaf = { ...GOBLIN, sight: { ...GOBLIN.sight, lit: 0, dark: 0, around: 0 }, hearing: 1 };

  /** What one at this distance behind the place where the Warrior comes down hears of it. */
  const listened = (far: number, left = WARRIOR.health) => {
    const sim = simOf(new FakeWorld(platform(3)), [
      at({ stats: { ...WARRIOR, health: left }, x: -1, y: 3 }),
      at({ stats: deaf, x: 0.42 + far, control: 'brain', everySeconds: 60 }),
    ]);
    step(sim, OVER);
    while (ofKind(sim.events, 'landed').length === 0 && sim.tick < 120) step(sim);
    return { heard: awareness(sim, 1, 0).heard, noise: sim.characters[0]?.noise };
  };

  it('is heard as far as its noise says, and no further', () => {
    const near = listened(13.9);
    const far = listened(14.1);

    expect(near.noise).toBe(RULES.combat.fall.noise);
    expect(near.heard).toBe(true);
    expect(far.heard).toBe(false);
  });

  it('that kills is heard as far as any deep one', () => {
    expect(listened(13.9, 30).heard).toBe(true);
    expect(listened(14.1, 30).heard).toBe(false);
  });

  it('that is shallow is as loud as a dodge and no more', () => {
    const sim = offPlatform(0.75);
    step(sim, OVER);
    while (ofKind(sim.events, 'landed').length === 0 && sim.tick < 120) step(sim);

    expect(sim.characters[0]?.noise).toBe(RULES.senses.noise.running);
  });
});

describe('two bodies and height', () => {
  it('on different floors do not stop each other', () => {
    // A goblin stands at the foot of the platform, where the dodge goes.
    const under = [at({ x: -1, y: 3 }), at({ stats: GOBLIN, x: 0.5 })];
    const sim = simOf(new FakeWorld(platform(3)), under);

    over(sim, 100);

    // He passed over its head and came down on it, and it is unharmed.
    expect(where(sim).y).toBe(0);
    expect(where(sim).x).toBeLessThan(0.9);
    expect(where(sim, 1)).toEqual({ x: 0.5, y: 0, z: 0 });
    expect(health(sim, 1)).toBe(GOBLIN.health);

    // And the two can part.
    const apart = Math.abs(where(sim).x - 0.5);
    expect(apart).toBeLessThan(WARRIOR.radius + GOBLIN.radius);
    run(sim, 30, move(1, 1, 0));
    expect(Math.abs(where(sim, 1).x - where(sim).x)).toBeGreaterThan(apart + 0.5);
  });

  it('on a stair stop each other', () => {
    const boxes = [slab(-10, 10, -5, 5, 0), slab(0, 10, -5, 5, 0.25)];
    const sim = simOf(new FakeWorld(boxes), [at({ x: -2 }), at({ stats: GOBLIN, x: 1, y: 0.25 })]);

    run(sim, 120, move(0, 1, 0));

    expect(where(sim, 1).x - where(sim).x).toBeCloseTo(
      WARRIOR.radius + GOBLIN.radius + CLEARANCE,
      6,
    );
  });

  it('start one above another, where their heights do not meet', () => {
    const boxes = [slab(-10, 10, -5, 5, 0), slab(-1, 1, -5, 5, 3)];

    expect(() => simOf(new FakeWorld(boxes), [at({ y: 3 }), at({ x: 0.1 })])).not.toThrow();
    expect(() => simOf(new FakeWorld(boxes), [at({ y: 3 }), at({ x: 0.1, y: 3 })])).toThrow(
      /no room/,
    );
  });

  it('that fall onto one spot can both leave it, whoever is listed first', () => {
    // Two platforms face each other over a gap, one higher than the other, and each of the two
    // dodges into it: their heights do not meet on the way, and both come down in one place.
    const boxes = [
      slab(-30, 30, -10, 10, 0),
      block(-10, -0.6, -10, 10, 3),
      block(0.6, 10, -10, 10, 5.5),
    ];
    const fall = (order: readonly [number, number]) => {
      const two = [at({ x: -1.6, y: 3 }), at({ x: 1.6, y: 5.5, facing: 180 })];
      const sim = simOf(
        new FakeWorld(boxes),
        order.map((one) => two[one] ?? expect.fail()),
      );
      const [left, right] = [order.indexOf(0), order.indexOf(1)];
      run(sim, 1, move(left, 1, 0), dodge(left), move(right, -1, 0), dodge(right));
      run(sim, 99, move(left, 0, 0), move(right, 0, 0));
      const down = [where(sim, left), where(sim, right)];
      run(sim, 60, move(left, 0, -1), move(right, 0, 1));
      return { down, parted: [where(sim, left), where(sim, right)] };
    };

    const one = fall([0, 1]);

    expect(fall([1, 0])).toEqual(one);
    const [a, b] = one.down;
    expect([a?.y, b?.y]).toEqual([0, 0]);
    expect(Math.abs((a?.x ?? 0) - (b?.x ?? 0))).toBeLessThan(2 * WARRIOR.radius);
    expect((one.parted[1]?.z ?? 0) - (one.parted[0]?.z ?? 0)).toBeGreaterThan(5);
  });
});

describe('two bodies that a fall brought to overlap', () => {
  /** A pit of 1.2 m square and 2 m deep: the two cannot stand in it without overlapping. */
  const wall = (minX: number, maxX: number, minZ: number, maxZ: number): Box => ({
    centre: { x: (minX + maxX) / 2, y: -1, z: (minZ + maxZ) / 2 },
    size: { x: maxX - minX, y: 2, z: maxZ - minZ },
  });
  const pocket = [
    slab(-10, 10, -10, 10, -2),
    wall(-10, 0, -10, 10),
    wall(1.2, 10, -10, 10),
    wall(0, 1.2, -10, 0),
    wall(0, 1.2, 1.2, 10),
  ];
  const apart = (sim: Sim): number => {
    const [a, b] = [where(sim, 0), where(sim, 1)];
    return Math.hypot(a.x - b.x, a.z - b.z);
  };

  it('can both still walk in a pocket that has no room for two', () => {
    // The Warrior stands in one corner, and the goblin comes down in the other.
    const sim = simOf(new FakeWorld(pocket), [
      at({ x: 0.785, y: -2, z: 0.785 }),
      at({ stats: GOBLIN, x: -1, z: 0.32 }),
    ]);
    step(sim, [move(1, 1, 0), dodge(1)]);
    run(sim, 100, move(1, 0, 0));
    expect(where(sim, 1).y).toBe(-2);
    expect(apart(sim)).toBeLessThan(WARRIOR.radius + GOBLIN.radius);

    for (const id of [0, 1]) {
      const reached = Array.from({ length: 16 }, (_, way) => {
        const before = where(sim, id);
        const angle = (way * Math.PI) / 8 + 0.1;
        run(sim, 3, move(id, Math.cos(angle), Math.sin(angle)));
        run(sim, 1, move(id, 0, 0));
        return Math.hypot(where(sim, id).x - before.x, where(sim, id).z - before.z);
      });
      expect(Math.max(...reached), `character ${String(id)}`).toBeGreaterThan(0.1);
    }
  });

  it('stop each other again once they have parted', () => {
    const sim = simOf(new FakeWorld(platform(3)), [
      at({ x: -1, y: 3 }),
      at({ stats: GOBLIN, x: 0.5 }),
    ]);
    over(sim, 100);
    expect(apart(sim)).toBeLessThan(WARRIOR.radius + GOBLIN.radius);
    run(sim, 60, move(1, 1, 0));
    run(sim, 1, move(1, 0, 0));
    expect(apart(sim)).toBeGreaterThan(1);

    run(sim, 120, move(1, -1, 0));

    expect(apart(sim)).toBeCloseTo(WARRIOR.radius + GOBLIN.radius + CLEARANCE, 6);
  });
});

describe('two that stand one above the other', () => {
  /** A floor at 0 and a ledge at 2.8 that ends just past x = 0. */
  const boxes: Box[] = [
    slab(-10, 10, -10, 10, 0),
    { centre: { x: -4.99, y: 2.65, z: 0 }, size: { x: 10.02, y: 0.3, z: 20 } },
  ];
  const heights = [0, 2.8];
  const orders = [
    [0, 1],
    [1, 0],
  ] as const;

  it('are told apart by their height when it matters who felled a third', () => {
    const felledBy = (order: (typeof orders)[number]) => {
      const goblins = order.map((one) =>
        at({ stats: GOBLIN, y: heights[one] ?? 0, skills: [STAB] }),
      );
      const sim = simOf(new FakeWorld(boxes), [
        at({ stats: { ...WARRIOR, health: 1 }, x: 1, facing: 180 }),
        ...goblins,
      ]);
      step(sim, [aim(1, 1, 0), aim(2, 1, 0)]);
      const events = run(sim, 60, use(1, STAB), use(2, STAB));
      const [died] = ofKind(events, 'died');
      return where(sim, died?.by ?? 0).y;
    };

    expect(felledBy(orders[0])).toBe(felledBy(orders[1]));
  });

  it('are told apart by their height when both reach for one flame', () => {
    const lights = [{ source: source(), position: { x: 0.8, y: 0.3, z: 0 } }];
    const takenBy = (order: (typeof orders)[number]) => {
      const two = order.map((one) => at({ y: heights[one] ?? 0 }));
      const sim = simOf(new FakeWorld(boxes), two, { lights });
      const events = run(
        sim,
        60,
        { kind: 'interact', character: 0 },
        { kind: 'interact', character: 1 },
      );
      const done = ofKind(events, 'quenched');
      expect(done).toHaveLength(1);
      return where(sim, done[0]?.character ?? 0).y;
    };

    expect(takenBy(orders[0])).toBe(takenBy(orders[1]));
  });
});

// Those that fall move first, so whoever walks under one of them on that tick finds it where it is.
describe('one who walks to where another comes down', () => {
  it.each([
    ['the faller', 0],
    ['the walker', 1],
  ])('is stopped on the tick on which their heights meet, with %s listed first', (_, first) => {
    let atTheBrim = 0;
    for (let start = 2; start < 3.6; start += 0.01) {
      const two = [at({ x: -1, y: 3 }), at({ stats: GOBLIN, x: start })];
      const sim = simOf(new FakeWorld(platform(3)), first === 0 ? two : two.reverse());
      const [faller, walker] = first === 0 ? [0, 1] : [1, 0];
      untilFalling(
        sim,
        OVER.map((command) => ({ ...command, character: faller })),
        faller,
      );
      const reach = WARRIOR.radius + GOBLIN.radius + CLEARANCE;
      const far = () => Math.abs(where(sim, faller).x - where(sim, walker).x);
      const meet = () => where(sim, faller).y < GOBLIN.height;
      step(sim, [move(walker, -1, 0), move(faller, 0, 0)]);
      while (falling(sim, faller)) {
        const [before, met] = [far(), meet()];
        step(sim);
        if (met || !meet()) continue;
        if (before >= reach - 1e-9 && before < reach + 0.1) atTheBrim += 1;
        // One who was under him already is free to go on.
        if (before >= reach - 1e-9 && far() < reach - 1e-9) {
          expect.fail(`from ${String(start)} he went from ${String(before)} to ${String(far())}`);
        }
      }
    }
    // Some of the starts put him right there.
    expect(atTheBrim).toBeGreaterThan(3);
  });
});

/** The tops that the boxes of a random place have, in metres. */
const TOPS = [-2, -1.25, -0.5, -0.25, 0, 0, 0.25, 0.75, 1, 2, 3];

/** A floor deep below, and boxes of many heights and sizes on it, some of them thin. */
function ruins(rng: Rng): Box[] {
  const between = (min: number, max: number): number => min + (max - min) * rng.next();
  return [
    slab(-8, 8, -8, 8, -3),
    ...Array.from({ length: 24 }, () => {
      const [x, z] = [between(-5, 5), between(-5, 5)];
      const [width, depth] = [between(0.1, 3), between(0.1, 3)];
      const top = TOPS[Math.floor(rng.next() * TOPS.length)] ?? 0;
      return {
        centre: { x, y: (top - 3.1) / 2, z },
        size: { x: width, y: top + 3.1, z: depth },
      };
    }),
  ];
}

interface Dive {
  readonly world: IWorldQuery;
  readonly boxes: readonly Box[];
  readonly sim: Sim;
  /** The height that it fell from. */
  readonly from: number;
}

/**
 * Puts a body of a random size somewhere on random boxes and has it dodge a random way, until many
 * have fallen. It gives each as it begins to fall.
 */
function dives(rng: Rng, wanted: number, check: (dive: Dive) => void): void {
  let found = 0;
  for (let tries = 0; found < wanted; tries += 1) {
    if (tries > wanted * 100) throw new Error('Hardly any body falls');
    const boxes = ruins(rng);
    const world = new FakeWorld(boxes);
    const radius = [0.3, 0.4, 0.45, 0.55, 0.1 + rng.next() * 0.5][tries % 5] ?? 0.3;
    const stats: Character = {
      ...WARRIOR,
      radius,
      height: 1.2 + rng.next(),
      dodge: { ...WARRIOR.dodge, distance: 1 + rng.next() * 3 },
    };
    const [x, z] = [rng.next() * 8 - 4, rng.next() * 8 - 4];
    const y = world.ground(0, { x, y: 3, z });
    const swept = { radius: radius + CLEARANCE, height: stats.height };
    if (y === -Infinity || world.sweep(swept, { x, y, z }, { x, y, z }, hit)) continue;
    const sim = simOf(world, [at({ stats, x, y, z })]);
    const way = [rng.next() - 0.5, rng.next() - 0.5] as const;
    step(sim, [move(0, ...way), dodge(0)]);
    for (let tick = 0; tick < 20 && !falling(sim); tick += 1) step(sim);
    if (!falling(sim)) continue;
    found += 1;
    check({ world, boxes, sim, from: where(sim).y });
  }
}

/** The highest top under the disc of a body, by a loop over all boxes. */
function underDisc(boxes: readonly Box[], radius: number, from: number, sim: Sim): number {
  const place = where(sim);
  let highest = -Infinity;
  for (const box of boxes) {
    const top = box.centre.y + box.size.y / 2;
    if (top <= from + STEP && distanceTo(box, place) <= radius + CLEARANCE + 1e-9) {
      highest = Math.max(highest, top);
    }
  }
  return highest;
}

describe('over random places', () => {
  it('a body is in no box on any tick of a fall, and lands on the highest thing under it', () => {
    let hung = 0;
    dives(createRng(41), 600, ({ world, boxes, sim, from }) => {
      const radius = sim.characters[0]?.stats.radius ?? 0;
      const onto = underDisc(boxes, radius, from, sim);
      while (falling(sim)) {
        step(sim);
        if (!inNoBox(world, sim)) expect.fail(`in a box at ${JSON.stringify(where(sim))}`);
      }
      if (where(sim).y !== onto) expect.fail(`at ${JSON.stringify(where(sim))}, ${String(onto)}`);
      if (world.ground(0, where(sim)) < onto - STEP) hung += 1;
    });
    // Many came down on the rim of something, with their middle beside it.
    expect(hung).toBeGreaterThan(50);
  });

  it('after every landing the body can move away', () => {
    dives(createRng(1307), 1500, ({ world, sim }) => {
      while (falling(sim)) step(sim);
      // The stagger passes.
      run(sim, 30, move(0, 0, 0));
      const down = where(sim);
      let moved = false;
      for (let way = 0; way < 16 && !moved; way += 1) {
        const angle = (way * Math.PI) / 8 + 0.1;
        run(sim, 2, move(0, Math.cos(angle), Math.sin(angle)));
        const now = where(sim);
        moved = Math.hypot(now.x - down.x, now.z - down.z) > 0.01;
      }
      if (!moved) expect.fail(`stuck at ${JSON.stringify(down)}`);
      if (!inNoBox(world, sim)) expect.fail(`in a box at ${JSON.stringify(where(sim))}`);
    });
  });
});
