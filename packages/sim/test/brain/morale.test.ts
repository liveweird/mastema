// Fear and flight. docs/design/ai.md says the same in words.
import type { Character, Skill, UtilityPersonality } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import type { Command, Sim } from '../../src';
import { awayFrom, fearOf } from '../../src/brain/morale';
import type { View } from '../../src/brain/view';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { GOBLIN, GOBLIN_SKILLS, STAB, WARRIOR } from '../combat/fixtures';
import { between, RULES, RUNS } from '../fixtures';
import { gather, type Member, ORDERS, thinker } from './casts';
import { decisionOf, fc, ordersOf, personalityOf, runFor, viewOf } from './scenes';

const TARGET: Character = {
  ...WARRIOR,
  health: 100_000,
  speed: { sneak: 0, walk: 0, run: 0 },
};
/** It does nothing of its own accord but flee. */
const CALM = {
  weights: { approach: 0, circle: 0, retreat: 0, attack: 0, heavyAttack: 0, feint: 0, flee: 1 },
};
const timid = (rest: Parameters<typeof personalityOf>[0] = {}): UtilityPersonality =>
  personalityOf({
    randomness: 0,
    lapses: 0,
    timingError: 0,
    courage: 0.4,
    ...rest,
    weights: { flee: 1, ...rest.weights },
  });

/** Sets how much of its health one still has, as a share. */
function hurt(sim: Sim, id: number, share: number): void {
  const { combat, characters } = sim as RunningSim;
  const fighter = combat[id];
  const stats = characters[id]?.stats;
  if (!fighter || !stats) throw new Error('There is no such character');
  fighter.health = stats.health * share;
}

/** Lets one fall where it stands. */
function fell(sim: Sim, id: number): void {
  const body = (sim as RunningSim).characters[id];
  const fighter = (sim as RunningSim).combat[id];
  if (!body || !fighter) throw new Error('There is no such character');
  body.dead = true;
  fighter.health = 0;
}

const placeOf = (sim: Sim, id: number) => {
  const { x, z } = (sim as RunningSim).characters[id]?.position ?? { x: NaN, z: NaN };
  return { x, z, far: Math.sqrt(x * x + z * z) };
};

/**
 * Its flights: the ticks on which it took one and on which each was over, how loud it was as it began,
 * and what it did on the tick that ended it.
 */
function flightsOf(
  sim: Sim,
  id: number,
  ticks: number,
): {
  fled: number[];
  rallied: number[];
  noises: number[];
  after: string[];
} {
  const found = {
    fled: [] as number[],
    rallied: [] as number[],
    noises: [] as number[],
    after: [] as string[],
  };
  runFor(sim, ticks, undefined, () => {
    for (const event of sim.events) {
      if (event.kind !== 'fled' && event.kind !== 'rallied') continue;
      if (event.character !== id) continue;
      found[event.kind].push(sim.tick);
      if (event.kind === 'fled') found.noises.push(sim.characters[id]?.noise ?? 0);
      else found.after.push(decisionOf(sim, id).option);
    }
  });
  return found;
}

describe.each(ORDERS)('listed %i, %i, %i: one that is badly hurt', (...listed) => {
  /** A goblin 3 m from its foe, an ally far off, and the foe. */
  const cast = (personality = timid(), ally: Partial<Member> = { x: -70 }): Member[] => [
    thinker(personality, { x: 3, facing: 180 }),
    { stats: GOBLIN, ...ally },
    { stats: TARGET, facing: 0 },
  ];

  it('runs for four seconds, and then turns to fight', () => {
    const { sim, idOf } = gather(cast(), listed);
    runFor(sim, 60);
    hurt(sim, idOf(0), 0.3);
    const { fled, rallied, noises, after } = flightsOf(sim, idOf(0), 400);

    expect(fled).toHaveLength(1);
    expect(rallied).toEqual([(fled[0] ?? 0) + 240]);
    expect(noises).toEqual([RULES.groups.call.reach]);
    expect(after).not.toContain('flee');
    expect(placeOf(sim, idOf(0)).far).toBeGreaterThan(8);
    expect(decisionOf(sim, idOf(0)).flees).toBe(false);
  });

  it('runs again only when something has frightened it more', () => {
    const { sim, idOf } = gather(cast(), listed);
    runFor(sim, 60);
    hurt(sim, idOf(0), 0.6);
    expect(flightsOf(sim, idOf(0), 300).fled).toHaveLength(1);
    const { position } = (sim as RunningSim).characters[idOf(0)] ?? {};
    Object.assign(position ?? {}, { x: 3, z: 0 });
    expect(flightsOf(sim, idOf(0), 300).fled).toHaveLength(0);

    Object.assign(position ?? {}, { x: 3, z: 0 });
    hurt(sim, idOf(0), 0.3);
    expect(flightsOf(sim, idOf(0), 300).fled).toHaveLength(1);
  });

  it('holds back once it has run', () => {
    const { sim, idOf } = gather(cast(), listed);
    runFor(sim, 60);
    hurt(sim, idOf(0), 0.3);
    runFor(sim, 260);
    // It has turned round and sees him again.
    const { position, facing } = (sim as RunningSim).characters[idOf(0)] ?? {};
    Object.assign(position ?? {}, { x: 4, z: 0 });
    Object.assign(facing ?? {}, { x: -1, z: 0 });
    runFor(sim, 90);

    const { role, roleWhy } = decisionOf(sim, idOf(0));
    expect([role, roleWhy]).toEqual(['hold', 'it is afraid']);

    // Nobody else is there to fight him, so it goes back, however much it still fears.
    runFor(sim, 420);
    expect(decisionOf(sim, idOf(0)).fear).toBeGreaterThan(0.7);
    expect(decisionOf(sim, idOf(0)).role).toBe('engage');
  });

  it('never runs at full courage', () => {
    const { sim, idOf } = gather(cast(timid({ courage: 1 })), listed);
    runFor(sim, 60);
    hurt(sim, idOf(0), 0.01);

    expect(flightsOf(sim, idOf(0), 600).fled).toEqual([]);
  });

  it('never runs when it came alone', () => {
    const { sim, idOf } = gather(cast(timid(), { stats: WARRIOR, x: -70 }), listed);
    runFor(sim, 60);
    hurt(sim, idOf(0), 0.05);

    expect(flightsOf(sim, idOf(0), 600).fled).toEqual([]);
    expect(decisionOf(sim, idOf(0)).scores.flee.why).toBe('it came alone');
    expect(decisionOf(sim, idOf(0)).fear).toBe(0);
  });
});

describe('one that has run', () => {
  /** Runs once, badly hurt, beside an ally who strikes at their foe every second, or stands idle. */
  function after(strikes: boolean) {
    const { sim } = gather([
      thinker(timid(), { x: 3, facing: 180 }),
      { stats: { ...GOBLIN, energy: 100_000 }, x: 1.5, z: 1, facing: 214, skills: [STAB] },
      { stats: TARGET, facing: 0 },
    ]);
    runFor(sim, 60);
    hurt(sim, 0, 0.01);
    const order = (tick: number): Command[] =>
      strikes && tick % 60 === 0 ? [{ kind: 'use', character: 1, skill: STAB.id }] : [];
    runFor(sim, 280, order);
    // It may have run out of sight of the fight, so it is put where it sees both.
    const { position, facing } = (sim as RunningSim).characters[0] ?? {};
    Object.assign(position ?? {}, { x: 5, z: 0 });
    Object.assign(facing ?? {}, { x: -1, z: 0 });
    expect(decisionOf(sim, 0).flees).toBe(false);
    return { sim, order };
  }

  it('holds back for as long as another does the fighting', () => {
    const { sim, order } = after(true);
    runFor(sim, 900, order);

    const { role, roleWhy } = decisionOf(sim, 0);
    expect([role, roleWhy]).toEqual(['hold', 'it is afraid']);
  });

  it('goes back in the end when the other only stands there', () => {
    const { sim } = after(false);
    runFor(sim, 900);

    expect(decisionOf(sim, 0).fear).toBeGreaterThan(0.4);
    // What it is then falls to it as to any other.
    expect(decisionOf(sim, 0).roleWhy).toBe('one is nearer');
  });
});

describe('a flight', () => {
  /** How it moved on each tick of its flight. */
  function moves(cast: readonly Member[], walls: ConstructorParameters<typeof FakeWorld>[0]) {
    const { sim } = gather(cast, undefined, new FakeWorld(walls));
    const body = (sim as RunningSim).characters[0];
    if (!body) throw new Error('Nobody flees');
    const start = { ...body.position };
    runFor(sim, 60);
    Object.assign(body.position, start);
    hurt(sim, 0, 0.2);
    const last = { x: NaN, z: NaN };
    const steps: { x: number; z: number }[] = [];
    const end = { ...last };
    runFor(sim, 400, undefined, () => {
      if (decisionOf(sim, 0).flees) {
        steps.push({ x: body.position.x - last.x, z: body.position.z - last.z });
        Object.assign(end, body.position);
      }
      Object.assign(last, { x: body.position.x, z: body.position.z });
    });
    return { sim, steps: steps.slice(1), end };
  }
  const goblin = thinker(timid({ ...CALM }), { x: 2, facing: 180 });

  it('is a run along a wall too, for it looks the way that it goes', () => {
    const { steps } = moves(
      [goblin, { stats: GOBLIN, x: 70 }, { stats: TARGET, x: -6, facing: 0 }],
      [{ centre: { x: 4, y: 1.5, z: 0 }, size: { x: 0.4, y: 3, z: 60 } }],
    );
    const run = GOBLIN.speed.run / 60;
    const fast = steps.filter(({ x, z }) => Math.hypot(x, z) > run * 0.9);

    expect(steps.length).toBeGreaterThan(200);
    expect(fast.length / steps.length).toBeGreaterThan(0.85);
  });

  it('ends when it gets no further, though the foe is not upon it', () => {
    // A corner, with an ally in the way out of it.
    const { steps, sim } = moves(
      [
        { ...goblin, x: -6, z: -4.2, facing: 30 },
        { stats: GOBLIN, x: -7.29, z: -6.31 },
        { stats: TARGET, x: -0.5, z: -1, facing: 210 },
      ],
      [
        { centre: { x: -9.5, y: 1.5, z: 0 }, size: { x: 1, y: 3, z: 40 } },
        { centre: { x: 0, y: 1.5, z: -7.5 }, size: { x: 40, y: 3, z: 1 } },
      ],
    );
    let most = 0;
    let row = 0;
    steps.forEach(({ x, z }, index) => {
      const before = steps[index - 1];
      row = before && x * before.x + z * before.z < 0 ? row + 1 : 0;
      most = Math.max(most, row);
    });

    expect(steps.length).toBeLessThan(200);
    expect(most).toBeLessThan(30);
    expect(decisionOf(sim, 0).flees).toBe(false);
  });

  /** A flight in the open from two foes that stand here and there. */
  const fromTwo = (x: number, z: number, thereX: number, thereZ: number) =>
    moves(
      [
        { ...goblin, x: 0, facing: 0 },
        { stats: GOBLIN, x: 70 },
        { stats: TARGET, x, z },
        { stats: TARGET, x: thereX, z: thereZ },
      ],
      [],
    );

  it('leads away from two foes, and more from the nearer', () => {
    const { end } = fromTwo(2.5, 0, 2.5, 9);

    expect(end.x).toBeLessThan(-10);
    expect(end.z).toBeLessThan(0);
    expect(end.z).toBeGreaterThan(end.x / 2);
  });

  it('leads across when two foes cancel out', () => {
    const foe = (x: number) => ({
      hostile: true,
      known: { fell: 0, sense: 'sight', place: { x, z: 0 } },
    });
    const between = (own: number, ...foes: number[]) => {
      const out = { x: 0, z: 0 };
      const others = foes.map(foe);
      const any = awayFrom({ others, own: { position: { x: own, z: 0 } } } as unknown as View, out);
      // `+ 0` makes a -0 the 0 that the eye reads.
      return { any, x: out.x + 0, z: out.z + 0 };
    };

    expect(between(0, 5, -5)).toEqual({ any: true, x: 0, z: 1 });
    // On top of the only one it goes somewhere all the same.
    expect(between(5, 5)).toEqual({ any: true, x: 1, z: 0 });
    expect(between(0)).toMatchObject({ any: false });
  });

  it('leads out from between two foes', () => {
    const { steps, end } = fromTwo(5, 0, -5, 0);
    const back = steps.filter(({ x, z }, index) => {
      const before = steps[index - 1];
      return before && x * before.x + z * before.z < 0;
    });

    expect(Math.abs(end.z)).toBeGreaterThan(8);
    expect(back.length).toBeLessThan(5);
  });

  it('that frightens it more on the way is still one flight', () => {
    const { sim } = gather([
      thinker(timid(), { x: 3, facing: 180 }),
      { stats: GOBLIN, x: 3.5, z: 2, facing: 210 },
      { stats: TARGET, facing: 0 },
    ]);
    runFor(sim, 60);
    hurt(sim, 0, 0.1);
    fell(sim, 1);
    const { fled, rallied } = flightsOf(sim, 0, 400);
    expect(fled).toHaveLength(1);
    expect(rallied).toEqual([(fled[0] ?? 0) + 240]);
  });
});

describe('one with company', () => {
  const cast: Member[] = [
    thinker(timid(), {
      stats: { ...GOBLIN, health: 1000, speed: TARGET.speed },
      x: 3,
      facing: 180,
    }),
    { stats: GOBLIN, x: 0.2, z: 2.2, facing: 265 },
    { stats: TARGET, facing: 0 },
  ];

  it('never runs while it is unhurt and nobody has fallen', () => {
    const { sim } = gather(cast);

    expect(flightsOf(sim, 0, 1200).fled).toEqual([]);
    expect(decisionOf(sim, 0).fear).toBe(0);
  });

  it('is shaken by each ally that it sees fall, for ten seconds', () => {
    const { sim } = gather(cast);
    runFor(sim, 60);
    fell(sim, 1);
    runFor(sim, 30);

    expect(viewOf(sim, 0).others[0]?.known.fell).toBe(61);
    // Alone now, and one has fallen.
    expect(decisionOf(sim, 0).fear).toBeCloseTo(0.55, 9);
    expect(decisionOf(sim, 0).flees).toBe(true);
    runFor(sim, 600);
    expect(decisionOf(sim, 0).fear).toBeCloseTo(0.3, 9);
  });

  it('is not shaken by a death that it did not see, until it finds the body', () => {
    // A wall between the two, and none between it and the foe.
    const wall = new FakeWorld([{ centre: { x: 5, y: 1.5, z: 3 }, size: { x: 8, y: 3, z: 0.2 } }]);
    const { sim } = gather(
      [cast[0], { stats: GOBLIN, x: 5, z: 5 }, cast[2]].filter((one) => one !== undefined),
      undefined,
      wall,
    );
    runFor(sim, 60);
    fell(sim, 1);
    runFor(sim, 60);
    expect(viewOf(sim, 0).others[0]?.known.fell).toBe(0);
    expect(decisionOf(sim, 0).fear).toBeCloseTo(0.3, 9);

    Object.assign((sim as RunningSim).characters[0]?.position ?? {}, { x: 4.6, z: 4.2 });
    runFor(sim, 14);
    expect(viewOf(sim, 0).others[0]?.known.fell).toBe(121);
  });
});

it('one that is cornered fights', () => {
  // A niche 1 m wide and as deep as it is, with the foe before it.
  const niche = new FakeWorld([
    { centre: { x: 0.8, y: 1.5, z: 0 }, size: { x: 0.2, y: 3, z: 4 } },
    { centre: { x: 0, y: 1.5, z: 0.7 }, size: { x: 1.6, y: 3, z: 0.2 } },
    { centre: { x: 0, y: 1.5, z: -0.7 }, size: { x: 1.6, y: 3, z: 0.2 } },
  ]);
  const { sim } = gather(
    [
      thinker(timid(), { x: 0.2, facing: 180 }),
      { stats: GOBLIN, x: 70 },
      { stats: TARGET, x: -1.4, facing: 0 },
    ],
    undefined,
    niche,
  );
  runFor(sim, 60);
  hurt(sim, 0, 0.2);
  let strikes = 0;
  const flights: string[] = [];
  runFor(sim, 600, undefined, () => {
    for (const event of sim.events) {
      if (event.kind === 'fled') flights.push(event.kind);
      if (event.kind === 'skillStarted' && event.character === 0) strikes += 1;
    }
  });

  expect(flights).toEqual([]);
  expect(decisionOf(sim, 0).scores.flee.why).toBe('it is cornered');
  expect(strikes).toBeGreaterThan(0);
});

it('a flight ends at once when it is cornered', () => {
  // A dead end 3 m on, which narrows its way out to where the foe comes from.
  const lane = new FakeWorld([
    { centre: { x: 6, y: 1.5, z: 0 }, size: { x: 0.2, y: 3, z: 4 } },
    { centre: { x: 3, y: 1.5, z: 0.7 }, size: { x: 6.2, y: 3, z: 0.2 } },
    { centre: { x: 3, y: 1.5, z: -0.7 }, size: { x: 6.2, y: 3, z: 0.2 } },
  ]);
  const { sim } = gather(
    [
      thinker(timid(), { x: 2, facing: 180 }),
      { stats: GOBLIN, x: 70 },
      { stats: { ...TARGET, speed: WARRIOR.speed }, x: -0.5, facing: 0 },
    ],
    undefined,
    lane,
  );
  runFor(sim, 50);
  hurt(sim, 0, 0.2);
  const found = { fled: 0, rallied: 0 };
  runFor(
    sim,
    230,
    () => [{ kind: 'move', character: 2, x: 1, z: 0, pace: 'walk' }],
    () => {
      for (const event of sim.events) {
        if (event.kind === 'fled' || event.kind === 'rallied') found[event.kind] ||= sim.tick;
      }
    },
  );

  expect(found.fled).toBeGreaterThan(0);
  expect(found.rallied - found.fled).toBeGreaterThan(20);
  expect(found.rallied - found.fled).toBeLessThan(240);
});

it('one that saw its foe fall turns to another', () => {
  const { sim } = gather([
    thinker(timid(), { x: 0, facing: 0 }),
    { stats: { ...WARRIOR, speed: TARGET.speed }, x: 4, facing: 180 },
    { stats: { ...WARRIOR, speed: TARGET.speed }, x: 9, z: 1, facing: 180 },
  ]);
  runFor(sim, 60);
  expect(viewOf(sim, 0).foe?.id).toBe(1);

  fell(sim, 1);
  runFor(sim, 14);

  expect(viewOf(sim, 0).foe?.id).toBe(2);
});

describe('fear', () => {
  const { fear, near } = RULES.groups;
  /** Its fear with so much health left, so many wounds, and these allies: at hand, fallen or away. */
  const at = (health: number, wounds: number, allies: readonly ('near' | 'fell' | 'away')[]) =>
    fearOf({
      tick: 1000,
      own: { health, wounds, position: { x: 0, y: 0, z: 0 } },
      lore: {
        near,
        blowHeight: RULES.combat.blowHeight,
        fear: { ...fear, fallenWithin: 600 },
        fearsFire: { keeps: 0, near: 0, fear: 0 },
      },
      others: allies.map((how) => ({
        hostile: false,
        known: {
          seen: how === 'near',
          heard: false,
          fell: how === 'fell' ? 900 : 0,
          place: { x: 1, y: 0, z: 1 },
        },
      })),
    } as unknown as View);
  const ally = fc.constantFrom('near' as const, 'fell' as const, 'away' as const);

  it('never falls when health is lost, and stays between 0 and 1', async () => {
    await fc.assert(
      fc.property(
        between(0, 1),
        between(0, 1),
        fc.nat(4),
        fc.array(ally, { maxLength: 4 }),
        (one, other, wounds, allies) => {
          const [less, more] = [Math.min(one, other), Math.max(one, other)];
          const [worse, better] = [at(less, wounds, allies), at(more, wounds, allies)];
          expect(worse).toBeGreaterThanOrEqual(better);
          expect(worse).toBeLessThanOrEqual(1);
          expect(better).toBeGreaterThanOrEqual(0);
        },
      ),
      RUNS,
    );
  });

  it('is made of what the rules say', () => {
    expect(at(1, 0, ['near'])).toBe(0);
    expect(at(1, 0, ['away'])).toBeCloseTo(0.3, 12);
    expect(at(0.5, 0, ['away'])).toBeCloseTo(0.6, 12);
    expect(at(0.5, 1, ['near'])).toBeCloseTo(0.25, 12);
    expect(at(0.5, 0, ['near', 'fell'])).toBeCloseTo(0.4, 12);
    expect(at(0, 4, ['fell', 'fell'])).toBe(1);
  });
});

describe('the way out', () => {
  const NICHE = [
    { centre: { x: 0.8, y: 1.5, z: 0 }, size: { x: 0.2, y: 3, z: 4 } },
    { centre: { x: 0, y: 1.5, z: 0.7 }, size: { x: 1.6, y: 3, z: 0.2 } },
    { centre: { x: 0, y: 1.5, z: -0.7 }, size: { x: 1.6, y: 3, z: 0.2 } },
  ];
  /** Until it flees it stays where it is. */
  const STAYS = { approach: 0, circle: 0, retreat: 0, attack: 0, heavyAttack: 0, feint: 0 };
  /** Whether one that is badly hurt takes flight, between these walls and with its foe so far off. */
  function flees(boxes: typeof NICHE, foe: number): boolean {
    const { sim } = gather(
      [
        thinker(timid({ weights: { ...timid().weights, ...STAYS } }), {
          stats: { ...GOBLIN, speed: TARGET.speed },
          x: -0.5,
          facing: 180,
        }),
        { stats: GOBLIN, x: 70 },
        { stats: TARGET, x: -0.5 - foe, facing: 0 },
      ],
      undefined,
      new FakeWorld(boxes),
    );
    runFor(sim, 60);
    hurt(sim, 0, 0.2);
    return flightsOf(sim, 0, 60).fled.length > 0;
  }

  it('may be to the side of a wall behind it', () => {
    expect(flees(NICHE.slice(0, 1), 1.6)).toBe(true);
    expect(flees(NICHE, 1.6)).toBe(false);
  });

  it('is not asked for while the foe is still far', () => {
    expect(flees(NICHE, 5)).toBe(true);
  });
});

describe('a foe that it saw fall', () => {
  const still = { ...WARRIOR, speed: TARGET.speed };

  it('is forgotten for one that it has not yet noticed', () => {
    const { sim } = gather([
      thinker(timid(), { stats: { ...GOBLIN, speed: TARGET.speed }, facing: 0 }),
      { stats: still, x: 4, facing: 180 },
      { stats: still, x: -30 },
    ]);
    runFor(sim, 60);
    expect(viewOf(sim, 0).foe?.id).toBe(1);
    fell(sim, 1);
    runFor(sim, 60);

    expect(viewOf(sim, 0).foe?.id).toBe(2);
  });

  it('is nobody to run from', () => {
    const { sim } = gather([
      thinker(timid(), { facing: 180 }),
      { stats: still, x: 1.5, facing: 180 },
      { stats: still, x: -5, facing: 0 },
      { stats: GOBLIN, x: 70 },
    ]);
    runFor(sim, 60);
    fell(sim, 1);
    runFor(sim, 30);
    hurt(sim, 0, 0.2);
    runFor(sim, 200);

    expect(placeOf(sim, 0).x).toBeGreaterThan(3);
  });
});

it('nobody calls for an ally that it saw fall', () => {
  const shout: Skill = {
    ...STAB,
    id: 'goblin-shout',
    aim: { kind: 'self' },
    windup: 0.15,
    harm: 'none',
    damage: 0,
    energy: 0,
    cooldown: 1,
    call: true,
  };
  const { sim } = gather([
    thinker(timid({ courage: 1, weights: { ...timid().weights, call: 1 } }), {
      stats: { ...GOBLIN, speed: TARGET.speed },
      skills: [...GOBLIN_SKILLS, shout],
    }),
    { stats: GOBLIN, x: 2, z: 2, facing: 180 },
    { stats: TARGET, x: 6, facing: 180 },
  ]);
  let calls = 0;
  const count = (): void => {
    for (const order of ordersOf(sim)) {
      if (order.kind === 'use' && order.skill === shout.id) calls += 1;
    }
  };
  runFor(sim, 200, undefined, count);
  expect(calls).toBe(1);

  fell(sim, 1);
  runFor(sim, 600, undefined, count);
  expect(calls).toBe(1);
});
