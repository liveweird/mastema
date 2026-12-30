// The parts that goblins take in a fight that they share, their turns, their calls and the lights
// that they put out. docs/design/ai.md says the same in words.
import type { Character, RoomArea, Skill, UtilityPersonality } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import type { Command, LightPlacement, Sim } from '../../src';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { GOBLIN, GOBLIN_SKILLS, STAB, use, WARRIOR } from '../combat/fixtures';
import { RULES, source } from '../fixtures';
import { ARCHER, ARCHERY, SHOT } from '../projectiles/fixtures';
import { gather, type Member, ORDERS, thinker } from './casts';
import { decisionOf, LIT, mindOf, ordersOf, personalityOf, runFor, viewOf } from './scenes';

const BOLD: Partial<UtilityPersonality> = { randomness: 0, lapses: 0, timingError: 0 };
/** So hardy that a fight goes on, and one who stands where he is put. */
const TARGET: Character = {
  ...WARRIOR,
  health: 100_000,
  speed: { sneak: 0, walk: 0, run: 0 },
  sight: { ...WARRIOR.sight },
};
const ROOTED: Character = { ...GOBLIN, speed: { sneak: 0, walk: 0, run: 0 } };
const SHOUT: Skill = {
  ...STAB,
  id: 'goblin-shout',
  aim: { kind: 'self' },
  windup: 0.15,
  harm: 'none',
  damage: 0,
  energy: 0,
  cooldown: 10,
  call: true,
};
const TORCH = source({ reach: 6, putOut: { seconds: 0.5, noise: 4 } });

const roleOf = (sim: Sim, id: number) => {
  const { role, roleWhy } = decisionOf(sim, id);
  return [role, roleWhy];
};

describe.each(ORDERS)('listed %i, %i, %i: a part in the fight', (...listed) => {
  /** The nearer goblin, the farther one with this personality, and their foe in the middle. */
  const pair = (flanks: number, rest: Partial<Member> = {}): Member[] => [
    thinker(personalityOf(BOLD), { stats: ROOTED, x: 3, facing: 180 }),
    thinker(personalityOf({ ...BOLD, flanks }), {
      stats: ROOTED,
      x: 0.5,
      z: 3.4,
      facing: 262,
      ...rest,
    }),
    { stats: TARGET, facing: 0 },
  ];

  it('falls to each by who is nearer to the foe', () => {
    const { sim, idOf } = gather(pair(1), listed);
    runFor(sim, 150);

    expect(roleOf(sim, idOf(0))).toEqual(['engage', 'nobody is nearer']);
    expect(roleOf(sim, idOf(1))).toEqual(['flank', 'one is nearer']);
  });

  it('is to hold back for one that never flanks', () => {
    const { sim, idOf } = gather(pair(0), listed);
    runFor(sim, 150);

    expect(roleOf(sim, idOf(1))).toEqual(['hold', 'one is nearer']);
  });

  it('is to engage for one that neither sees nor hears its ally', () => {
    // A wall between the two, which leaves both their line to the foe.
    const wall = new FakeWorld([
      { centre: { x: 3.4, y: 1.5, z: 1.4 }, size: { x: 3, y: 3, z: 0.2 } },
    ]);
    const cast = pair(1, { x: 1, z: 4.5, facing: 257 });
    const deaf = cast.map((one) => ({ ...one, stats: { ...(one.stats ?? GOBLIN), hearing: 0 } }));
    const { sim, idOf } = gather(deaf, listed, wall);
    runFor(sim, 150);

    expect(viewOf(sim, idOf(1)).known.seen).toBe(true);
    expect(roleOf(sim, idOf(1))).toEqual(['engage', 'it is alone']);
  });
});

it('of three, the farthest holds back', () => {
  const cast: Member[] = [
    thinker(personalityOf(BOLD), { stats: ROOTED, x: 3, facing: 180 }),
    thinker(personalityOf({ ...BOLD, flanks: 1 }), { stats: ROOTED, x: 3, z: 2.5, facing: 220 }),
    thinker(personalityOf({ ...BOLD, flanks: 1 }), { stats: ROOTED, x: 4, z: -3, facing: 143 }),
    { stats: TARGET, facing: 0 },
  ];
  const { sim } = gather(cast);
  runFor(sim, 150);

  expect([0, 1, 2].map((id) => roleOf(sim, id)[0])).toEqual(['engage', 'flank', 'hold']);
});

it('a part is kept for a second', () => {
  const cast: Member[] = [
    thinker(personalityOf(BOLD), { stats: ROOTED, x: 3, facing: 180 }),
    thinker(personalityOf(BOLD), { stats: ROOTED, x: 4, z: 2, facing: 207 }),
    { stats: TARGET, facing: 0 },
  ];
  const { sim } = gather(cast);
  runFor(sim, 150);
  const changes: number[] = [];
  let last = roleOf(sim, 0)[0];
  runFor(
    sim,
    300,
    () => [],
    () => {
      // They swap places again and again.
      const [one, other] = (sim as RunningSim).characters;
      if (sim.tick % 10 === 0 && one && other) {
        const { x, z } = one.position;
        Object.assign(one.position, { x: other.position.x, z: other.position.z });
        Object.assign(other.position, { x, z });
      }
      const [role] = roleOf(sim, 0);
      if (role !== last) changes.push(sim.tick);
      last = role;
    },
  );

  expect(changes.length).toBeGreaterThan(0);
  for (const [place, tick] of changes.entries()) {
    if (place > 0) expect(tick - (changes[place - 1] ?? 0)).toBeGreaterThanOrEqual(60);
  }
});

/** The ticks on which each began a blow, by its place in the cast. */
function strikesOf(
  sim: Sim,
  idOf: (who: number) => number,
  ticks: number,
  orders: (tick: number) => Command[] = () => [],
): { who: number; tick: number }[] {
  const found: { who: number; tick: number }[] = [];
  runFor(sim, ticks, orders, () => {
    for (const event of sim.events) {
      if (event.kind !== 'skillStarted') continue;
      const who = [0, 1, 2].find((place) => idOf(place) === event.character);
      if (who !== undefined && who < 2) found.push({ who, tick: sim.tick });
    }
  });
  return found;
}

/** The floor on each side of x = 0. */
const HALVES: readonly RoomArea[] = [-20, 20].map((x) => ({
  centre: { x, y: 1.5, z: 0 },
  size: { x: 40, y: 5, z: 80 },
}));

describe.each(ORDERS)('listed %i, %i, %i: turns', (...listed) => {
  const cast = (waitsTurn: number): Member[] => {
    // They think at different times, or two so alike would always strike as one.
    const every = (decideEvery: number) =>
      personalityOf({
        ...BOLD,
        reaction: 0.1,
        randomness: 0.4,
        decideEvery,
        waitsTurn,
        keepDistance: 1.3,
        flanks: 1,
      });
    // One on each side of him, so that each sees the other past him.
    return [
      thinker(every(0.2), { stats: { ...ROOTED, energy: 5000 }, x: 1.2, facing: 180 }),
      thinker(every(0.35), { stats: { ...ROOTED, energy: 5000 }, x: -1.2, facing: 0 }),
      { stats: { ...TARGET, poise: { factor: 0, least: 0 } }, facing: 90 },
    ];
  };

  // Turns and parts go by whom one senses, so also between two who did not come together.
  it.each([
    ['that came together', []],
    ['from two areas', HALVES],
  ])('two allies %s that see each other do not begin an attack within the wait', (_, areas) => {
    const { sim, idOf } = gather(cast(0.9), listed, new FakeWorld([]), 1, LIT, RULES, areas);
    const strikes = strikesOf(sim, idOf, 1800);

    expect(new Set(strikes.map(({ who }) => who)).size).toBe(2);
    let near = 0;
    for (const [place, { who, tick }] of strikes.entries()) {
      const before = strikes.slice(0, place).filter((one) => one.who !== who);
      const last = before.at(-1)?.tick ?? -1000;
      // For as long as it takes to see the other begin, both may.
      if (tick - last <= 8) near += 1;
      else expect(tick - last).toBeGreaterThanOrEqual(54);
    }
    expect(near).toBeLessThan(strikes.length / 2);
  });

  it('without a wait they do', () => {
    const { sim, idOf } = gather(cast(0), listed);
    const strikes = strikesOf(sim, idOf, 1800);
    const soon = strikes.filter(({ who, tick }) =>
      strikes.some((one) => one.who !== who && tick - one.tick > 8 && tick - one.tick < 54),
    );

    expect(soon.length).toBeGreaterThan(0);
  });
});

describe.each(ORDERS)('listed %i, %i, %i: the flanker', (...listed) => {
  it("ends in the foe's rear arc when there is room", () => {
    const calm = { weights: { attack: 0, heavyAttack: 0, feint: 0, interrupt: 0 } };
    const cast: Member[] = [
      thinker(personalityOf({ ...BOLD, ...calm }), { stats: ROOTED, x: 2.5, facing: 180 }),
      thinker(personalityOf({ ...BOLD, ...calm, flanks: 1 }), { x: 4, z: 3, facing: 210 }),
      { stats: TARGET, facing: 0 },
    ];
    const { sim, idOf } = gather(cast, listed);
    runFor(sim, 600);

    const { x, z } = (sim as RunningSim).characters[idOf(1)]?.position ?? { x: 0, z: 0 };
    // Behind one who looks along +x, by at least 120 degrees.
    expect(x / Math.sqrt(x * x + z * z)).toBeLessThan(-0.5);
    expect(Math.sqrt(x * x + z * z)).toBeLessThan(4.5);
  });
});

describe.each(ORDERS)('listed %i, %i, %i: a call', (...listed) => {
  const caller = personalityOf({ ...BOLD, weights: { call: 1 } });
  const skills = [...GOBLIN_SKILLS, SHOUT];
  const callsIn = (cast: Member[], ticks = 900): number[] => {
    const { sim, idOf } = gather(cast, listed);
    const ticksOf: number[] = [];
    runFor(sim, ticks, undefined, () => {
      for (const event of sim.events) {
        if (event.kind === 'called' && event.character === idOf(0)) ticksOf.push(sim.tick);
      }
    });
    return ticksOf;
  };
  const foe: Member = { stats: TARGET, x: 7, facing: 180 };

  it('goes out again and again while an ally stays away', () => {
    const calls = callsIn([
      thinker(caller, { stats: ROOTED, skills }),
      { stats: GOBLIN, x: -70 },
      foe,
    ]);

    expect(calls.length).toBe(2);
    expect((calls[1] ?? 0) - (calls[0] ?? 0)).toBeGreaterThanOrEqual(600);
  });

  it('goes out once when they are all there', () => {
    const calls = callsIn([
      thinker(caller, { stats: ROOTED, skills }),
      { stats: GOBLIN, x: 2, z: 1 },
      foe,
    ]);

    expect(calls.length).toBe(1);
  });

  it('does not go out when it has nobody', () => {
    expect(
      callsIn([thinker(caller, { stats: ROOTED, skills }), { stats: WARRIOR, x: -70 }, foe]),
    ).toEqual([]);
  });
});

describe.each(ORDERS)('listed %i, %i, %i: a light that gives an enemy away', (...listed) => {
  const dark = (x: number, z: number): LightPlacement => ({
    source: TORCH,
    position: { x, y: 1.2, z },
    lit: false,
  });
  /** One that looks for a foe who is far off, with a light 6 m to its side that he lights. */
  function start(snuff: number, foe: Partial<Member> = {}) {
    const cast: Member[] = [
      thinker(personalityOf({ ...BOLD, weights: { snuff } })),
      { stats: GOBLIN, x: -70 },
      { stats: TARGET, x: 70, ...foe },
    ];
    const { sim, idOf } = gather(cast, listed, undefined, 1, [dark(0, 6)]);
    runFor(sim, 10);
    const light = (sim as RunningSim).lights[0];
    const self = (sim as RunningSim).characters[idOf(0)];
    if (!light || !self) throw new Error('The scene is not whole');
    return { sim, idOf, light, self };
  }

  it('draws one that puts out no lights to it, when it is new', () => {
    const { sim, idOf, light, self } = start(0);
    Object.assign(light, { lit: true, litBy: idOf(2) });
    runFor(sim, 480);

    expect(self.position.z).toBeGreaterThan(5);
    expect(light.lit).toBe(true);
  });

  it('draws nobody when it burned from the start', () => {
    const cast: Member[] = [
      thinker(personalityOf(BOLD)),
      { stats: GOBLIN, x: -70 },
      { stats: TARGET, x: 70 },
    ];
    const { sim, idOf } = gather(cast, listed, undefined, 1, [{ ...dark(0, 6), lit: true }]);
    runFor(sim, 480);

    expect((sim as RunningSim).characters[idOf(0)]?.position).toMatchObject({ x: 0, z: 0 });
  });

  it('is put out by one that does so', () => {
    const { sim, idOf, light } = start(1);
    Object.assign(light, { lit: true, litBy: idOf(2) });
    runFor(sim, 600);

    expect(light.lit).toBe(false);
  });

  it('is left alone while a foe is near to it', () => {
    const { sim, idOf, light } = start(1, { x: 0, z: 8, facing: 90 });
    Object.assign(light, { lit: true, litBy: idOf(2) });
    let asked = false;
    runFor(sim, 600, undefined, () => {
      asked ||= ordersOf(sim).some(({ kind }) => kind === 'interact');
    });

    expect(asked).toBe(false);
    expect(light.lit).toBe(true);
  });
});

describe.each(ORDERS)('listed %i, %i, %i: the torch on the floor', (...listed) => {
  const fallen = (x: number, z: number): LightPlacement => ({
    source: TORCH,
    position: { x, y: 0.3, z },
    carriedBy: listed.indexOf(2),
  });
  /** One engages, one holds back, and their foe has dropped his torch at this place. */
  function start(x: number, z: number) {
    const personality = personalityOf({
      ...BOLD,
      weights: { snuff: 1, attack: 0, heavyAttack: 0 },
    });
    const cast: Member[] = [
      thinker(personality, { stats: ROOTED, x: 2, facing: 180 }),
      thinker(personality, { x: 6, z: 2, facing: 198 }),
      { stats: TARGET, facing: 0 },
    ];
    const { sim, idOf } = gather(cast, listed, undefined, 1, [...LIT, fallen(x, z)]);
    runFor(sim, 1, () => [{ kind: 'drop', character: idOf(2) }]);
    const light = (sim as RunningSim).lights[1];
    if (!light) throw new Error('There is no torch');
    expect(light.carriedBy).toBeNull();
    Object.assign(light.position, { x, z });
    return { sim, idOf, light };
  }

  it('is put out by the one that holds back, not by the one that engages', () => {
    const { sim, idOf, light } = start(5, 5);
    const who = new Set<number>();
    runFor(sim, 600, undefined, () => {
      for (const event of sim.events) if (event.kind === 'quenched') who.add(event.character);
    });

    expect(light.lit).toBe(false);
    expect([...who]).toEqual([idOf(1)]);
  });

  it('is left alone within the reach of the foe', () => {
    const { sim, light } = start(0.8, 1.5);
    runFor(sim, 600);

    expect(light.lit).toBe(true);
  });
});

describe('who counts as at the fight', () => {
  const engager = (x: number, rest: Partial<Member> = {}): Member =>
    thinker(personalityOf(BOLD), { stats: ROOTED, x, facing: 180, ...rest });

  it('is nobody farther than 8 m from the foe', () => {
    for (const [far, why] of [
      [7.5, 'nobody is nearer'],
      [8.5, 'it is alone'],
    ] as const) {
      const { sim } = gather([
        engager(-3, { facing: 0 }),
        { stats: GOBLIN, x: far },
        { stats: TARGET, x: 0 },
      ]);
      runFor(sim, 150);
      expect(roleOf(sim, 0)).toEqual(['engage', why]);
    }
  });

  it('an archer keeps to its bow, and is never the one who engages for another', () => {
    const cast: Member[] = [
      thinker(personalityOf(BOLD), {
        stats: { ...ARCHER, speed: ROOTED.speed },
        skills: [SHOT, STAB],
        x: 3,
        facing: 180,
      }),
      engager(0.5, { x: 0.5, z: 3.4, facing: 262 }),
      { stats: TARGET, facing: 0 },
    ];
    const { sim } = gather(cast, undefined, undefined, 1, LIT, ARCHERY);
    runFor(sim, 150);

    expect(roleOf(sim, 0)).toEqual(['hold', 'it shoots from afar']);
    expect(roleOf(sim, 1)).toEqual(['engage', 'nobody is nearer']);
  });
});

it('draws once whether it flanks, for as long as it is the second', () => {
  let flanks = 0;
  for (let seed = 1; seed <= 24; seed += 1) {
    const { sim } = gather(
      [
        thinker(personalityOf(BOLD), { stats: ROOTED, x: 3, facing: 180 }),
        thinker(personalityOf({ ...BOLD, flanks: 0.5 }), {
          stats: ROOTED,
          x: 0.5,
          z: 3.4,
          facing: 262,
        }),
        { stats: TARGET, facing: 0 },
      ],
      undefined,
      undefined,
      seed,
    );
    const seen = new Set<string>();
    runFor(sim, 120);
    runFor(sim, 480, undefined, () => seen.add(roleOf(sim, 1)[0] ?? ''));
    expect(seen.size).toBe(1);
    if (seen.has('flank')) flanks += 1;
  }

  expect(flanks).toBeGreaterThan(4);
  expect(flanks).toBeLessThan(20);
});

describe('a wait', () => {
  /** An ally at the fight with its foe strikes at tick 100; how long the brain then waits. */
  const waitOf = (allies: number, personality: Partial<UtilityPersonality>, aimed = 180) => {
    const cast: Member[] = [
      thinker(personalityOf({ ...BOLD, reaction: 0.1, waitsTurn: 0.9, ...personality }), {
        stats: ROOTED,
        x: -1.4,
        facing: 0,
      }),
      { stats: TARGET, facing: 180 },
      { stats: ROOTED, x: 2.5, facing: aimed },
      ...Array.from({ length: allies - 1 }, (_, one) => ({ stats: ROOTED, x: 3, z: 2 + one })),
    ];
    const { sim } = gather(cast);
    let ticks = 0;
    runFor(
      sim,
      240,
      (tick) => (tick === 100 ? [use(2, STAB)] : []),
      () => {
        if (sim.tick < 100) return;
        const { scores } = decisionOf(sim, 0);
        expect(scores.feint.why === 'it waits its turn').toBe(
          scores.attack.why === 'it waits its turn',
        );
        if (scores.attack.why === 'it waits its turn') ticks += 1;
      },
    );
    return ticks;
  };

  it('is as long as its nature says, and shorter for each further ally', () => {
    const calm = { decideEvery: 0.02 };
    const alone = waitOf(1, { ...calm, emboldened: 0.3 });
    expect(alone).toBeGreaterThan(44);
    expect(alone).toBeLessThanOrEqual(54);
    expect(waitOf(2, { ...calm, emboldened: 0.3 })).toBe(alone - 18);
    expect(waitOf(2, { ...calm, emboldened: 0 })).toBe(alone);
  });

  it('is not for an ally that strikes at another', () => {
    expect(waitOf(1, { decideEvery: 0.02 }, 0)).toBe(0);
  });
});

it('nobody begins a blow while it knows that an ally began one within the wait', () => {
  // They have to step in first, and between the choice and the blow the other may strike.
  let strikes = 0;
  for (let seed = 1; seed <= 60; seed += 1) {
    const one = (decideEvery: number) =>
      personalityOf({ randomness: 0.4, decideEvery, waitsTurn: 0.9, keepDistance: 2.8, flanks: 1 });
    const stats = { ...GOBLIN, energy: 5000 };
    const { sim } = gather(
      [
        thinker(one(0.3), { stats, x: 2.8, facing: 180 }),
        thinker(one(0.5), { stats, x: -2.8, facing: 0 }),
        { stats: { ...TARGET, poise: { factor: 0, least: 0 } }, facing: 90 },
      ],
      undefined,
      undefined,
      seed,
    );
    runFor(sim, 900, undefined, () => {
      for (const event of sim.events) {
        if (event.kind !== 'skillStarted' || event.character > 1) continue;
        strikes += 1;
        const last = mindOf(sim, event.character).marks[1 - event.character]?.struckAt ?? 0;
        expect(sim.tick - last).toBeGreaterThanOrEqual(54);
      }
    });
  }

  expect(strikes).toBeGreaterThan(50);
});

it('a flanker that has come to the far side stands still there', () => {
  const calm = { weights: { attack: 0, heavyAttack: 0, feint: 0, interrupt: 0 } };
  const { sim } = gather([
    thinker(personalityOf({ ...BOLD, ...calm }), { stats: ROOTED, x: 2.5, facing: 180 }),
    thinker(personalityOf({ ...BOLD, ...calm, flanks: 1 }), { x: 4, z: 3, facing: 210 }),
    { stats: TARGET, facing: 0 },
  ]);
  runFor(sim, 700);
  const { x, z } = (sim as RunningSim).characters[1]?.position ?? { x: 0, z: 0 };
  runFor(sim, 200);

  expect((sim as RunningSim).characters[1]?.position).toMatchObject({ x, z });
});

it('one that engages leaves the light to others while it sees its foe', () => {
  const { sim } = gather(
    [
      thinker(personalityOf({ ...BOLD, weights: { snuff: 1 } }), {
        stats: ROOTED,
        x: 4,
        facing: 180,
      }),
      { stats: TARGET },
    ],
    undefined,
    undefined,
    1,
    [...LIT, { source: TORCH, position: { x: 6, y: 0.3, z: 6 }, carriedBy: 1 }],
  );
  runFor(sim, 1, () => [{ kind: 'drop', character: 1 }]);
  const torch = (sim as RunningSim).lights[1];
  if (!torch) throw new Error('There is no torch');
  Object.assign(torch.position, { x: 6, z: 6 });
  runFor(sim, 200);

  expect(decisionOf(sim, 0).scores.snuff).toEqual({
    score: 0,
    why: 'it has the enemy to see to',
  });
});

it('a light is put out by one that is only suspicious', () => {
  const { sim } = gather(
    [thinker(personalityOf({ ...BOLD, weights: { snuff: 1 } })), { stats: TARGET, x: 70 }],
    undefined,
    undefined,
    1,
    [{ source: TORCH, position: { x: 0.9, y: 1.2, z: 0 }, lit: false }],
  );
  runFor(sim, 10);
  Object.assign((sim as RunningSim).lights[0] ?? {}, { lit: true, litBy: 1 });
  let stage = '';
  runFor(sim, 400, undefined, () => {
    if (ordersOf(sim).some(({ kind }) => kind === 'interact')) stage ||= mindOf(sim, 0).stage;
  });

  expect(stage).toBe('suspicious');
  expect((sim as RunningSim).lights[0]?.lit).toBe(false);
});

it('one that came to a call looks about where the caller stood', () => {
  const { sim } = gather([
    thinker(personalityOf(BOLD), { facing: 90 }),
    { stats: { ...GOBLIN, speed: { sneak: 0, walk: 0, run: 0 } }, x: 4, skills: [SHOUT] },
    { stats: TARGET, x: 70 },
  ]);
  runFor(sim, 1, () => [use(1, SHOUT)]);
  const ways = new Set<number>();
  runFor(sim, 480, undefined, () => {
    const { position, facing } = (sim as RunningSim).characters[0] ?? {};
    if (!position || !facing || position.x < 2) return;
    ways.add(Math.round((Math.atan2(facing.z, facing.x) * 4) / Math.PI));
  });

  expect(ways.size).toBeGreaterThan(3);
});

describe('with the weights that the game gives a goblin', () => {
  /** What draws it, one against the other, as in content/personalities/goblin-skirmisher.json. */
  const drawn = (rest: Parameters<typeof personalityOf>[0]): UtilityPersonality =>
    personalityOf({
      ...BOLD,
      keepDistance: 2.8,
      randomness: 0.15,
      waitsTurn: 0.9,
      emboldened: 0.3,
      ...rest,
      weights: {
        approach: 1,
        circle: 0.7,
        retreat: 1,
        attack: 1.1,
        heavyAttack: 1.2,
        dodge: 0.6,
        call: 1,
        snuff: 0.8,
        ...rest?.weights,
      },
    });
  const peaceful = drawn({
    flanks: 0,
    weights: { attack: 0, heavyAttack: 0, feint: 0, interrupt: 0 },
  });
  /** The foe at the middle has dropped his torch at (x, 0). Says when it went out, and how near to him
   * the one that holds back came before. */
  function outAt(x: number, holder: Partial<Member>): { out: number; near: number } {
    const fallen: LightPlacement = {
      source: TORCH,
      position: { x, y: 0.3, z: 0 },
      carriedBy: 2,
    };
    const { sim } = gather(
      [
        thinker(peaceful, { stats: ROOTED, x: -2, facing: 0 }),
        thinker(peaceful, holder),
        { stats: TARGET, facing: 0 },
      ],
      undefined,
      undefined,
      1,
      [...LIT, fallen],
    );
    runFor(sim, 1, () => [{ kind: 'drop', character: 2 }]);
    const light = (sim as RunningSim).lights[1];
    const body = (sim as RunningSim).characters[1];
    if (!light || !body) throw new Error('The scene is not whole');
    Object.assign(light.position, { x, z: 0 });
    let out = 0;
    let near = Infinity;
    runFor(sim, 900, undefined, () => {
      if (!light.lit) out ||= sim.tick;
      if (light.lit) near = Math.min(near, Math.hypot(body.position.x, body.position.z));
    });
    return { out, near };
  }

  it.each([5.5, 6.5, 8, 10])('one that holds back puts out a torch %d m from the foe', (x) => {
    expect(outAt(x, { x: 4.3, z: 2, facing: 205 }).out).toBeGreaterThan(0);
  });

  it('it goes to a light with the foe straight behind it', () => {
    expect(outAt(8, { x: 4.3, z: 0, facing: 180 }).out).toBeGreaterThan(0);
  });

  it('it goes round the foe to a light behind him, and never within his reach', () => {
    const { out, near } = outAt(-5, { x: 4.3, z: 0, facing: 180 });
    expect(out).toBeGreaterThan(0);
    expect(near).toBeGreaterThan(2.9);
  });

  it('it calls before it sets out, from however far off', () => {
    for (let seed = 1; seed <= 20; seed += 1) {
      const { sim } = gather(
        [
          thinker(drawn({}), { skills: [SHOUT, ...GOBLIN_SKILLS] }),
          { stats: GOBLIN, x: -70 },
          { stats: TARGET, x: 10, facing: 180 },
        ],
        undefined,
        undefined,
        seed,
      );
      const first: string[] = [];
      runFor(sim, 200, undefined, () => {
        const { option } = decisionOf(sim, 0);
        if (option !== 'none' && first.length === 0) first.push(option);
      });
      expect(first).toEqual(['call']);
    }
  });

  it('a flanker that cannot get round does not walk to and fro, and strikes', () => {
    // The foe has his back to a wall.
    const wall = new FakeWorld([
      { centre: { x: -0.9, y: 1.5, z: 0 }, size: { x: 0.6, y: 3, z: 40 } },
    ]);
    const strikes = [0, 0];
    let turns = 0;
    for (let seed = 1; seed <= 6; seed += 1) {
      const { sim } = gather(
        [
          thinker(drawn({}), { stats: { ...ROOTED, energy: 5000 }, x: 1.2, facing: 180 }),
          thinker(drawn({ flanks: 1 }), {
            stats: { ...GOBLIN, energy: 5000 },
            x: 3,
            z: 3,
            facing: 225,
          }),
          { stats: TARGET, facing: 0 },
        ],
        undefined,
        wall,
        seed,
      );
      const body = (sim as RunningSim).characters[1];
      if (!body) throw new Error('There is no flanker');
      const last = { ...body.position };
      const way = { x: 0, z: 0 };
      runFor(sim, 1200, undefined, () => {
        for (const event of sim.events) {
          if (event.kind === 'skillStarted' && event.character < 2) {
            strikes[event.character] = (strikes[event.character] ?? 0) + 1;
          }
        }
        const x = body.position.x - last.x;
        const z = body.position.z - last.z;
        Object.assign(last, body.position);
        if (Math.hypot(x, z) < 0.001) return;
        if (x * way.x + z * way.z < 0) turns += 1;
        Object.assign(way, { x, z });
      });
    }
    // Two minutes in all: it struck twice and turned some 2,400 times before it knew the way was shut.
    expect(strikes[1]).toBeGreaterThan(0.4 * (strikes[0] ?? 0));
    expect(turns).toBeLessThan(400);
  });
});

it('one that neither sees nor hears its ally acts as if it had none, but that it may call', () => {
  const ways = [true, false].map((hasAlly) => {
    const cast: Member[] = [
      thinker(personalityOf({ ...BOLD, flanks: 1, waitsTurn: 1, weights: { snuff: 1 } }), {
        x: 5,
        facing: 180,
      }),
      { stats: TARGET, facing: 0 },
      ...(hasAlly ? [{ stats: GOBLIN, x: 70 }] : []),
    ];
    const { sim } = gather(cast);
    const way: unknown[] = [];
    runFor(sim, 1200, undefined, () => {
      const { position, facing, noise } = (sim as RunningSim).characters[0] ?? {};
      way.push([{ ...position }, { ...facing }, noise, decisionOf(sim, 0).option]);
    });
    return JSON.stringify(way);
  });

  expect(ways[0] === ways[1]).toBe(true);
});

it.each([0.8, 2])('one asks once to put out a light that takes %d s', (seconds) => {
  const lamp: LightPlacement = {
    source: source({ reach: 6, putOut: { seconds, noise: 4 } }),
    position: { x: 0.9, y: 1.2, z: 0 },
    lit: false,
  };
  const { sim } = gather(
    [thinker(personalityOf({ ...BOLD, weights: { snuff: 1 } })), { stats: TARGET, x: 70 }],
    undefined,
    undefined,
    1,
    [lamp],
  );
  runFor(sim, 10);
  Object.assign((sim as RunningSim).lights[0] ?? {}, { lit: true, litBy: 1 });
  let asked = 0;
  const events: string[] = [];
  runFor(sim, 400, undefined, () => {
    if (ordersOf(sim).some(({ kind }) => kind === 'interact')) asked += 1;
    for (const { kind } of sim.events)
      if (kind === 'quenched' || kind === 'refused') events.push(kind);
  });

  expect(asked).toBe(1);
  expect(events).toEqual(['quenched']);
});

describe.each(ORDERS)('listed %i, %i, %i: one that waits behind a friend', (...listed) => {
  /** A passage of 2 m along x, too narrow for a goblin to circle in. */
  const PASSAGE = new FakeWorld(
    [-1.5, 1.5].map((z) => ({ centre: { x: 2, y: 1.5, z }, size: { x: 16, y: 3, z: 1 } })),
  );
  const calm = personalityOf({ ...BOLD, weights: { circle: 1, attack: 0, heavyAttack: 0 } });

  /** What it does in 10 s, once it has taken its part behind a friend who is at the foe. */
  function waiting(world: FakeWorld) {
    const cast: Member[] = [
      thinker(calm, { stats: ROOTED, x: 1.5, facing: 180 }),
      thinker(calm, { x: 4.4, facing: 180 }),
      { stats: TARGET, facing: 0 },
    ];
    const { sim, idOf } = gather(cast, listed, world);
    runFor(sim, 180);
    const body = (sim as RunningSim).characters[idOf(1)];
    if (!body) throw new Error('There is nobody waiting');
    let side = mindOf(sim, idOf(1)).side;
    let turns = 0;
    const places = [{ ...body.position }];
    runFor(sim, 600, undefined, () => {
      expect(roleOf(sim, idOf(1))).toEqual(['hold', 'one is nearer']);
      expect(decisionOf(sim, idOf(1)).option).toBe('circle');
      const now = mindOf(sim, idOf(1)).side;
      turns += now === side ? 0 : 1;
      side = now;
      places.push({ ...body.position });
    });
    // The longest way that it walks in any 2 s.
    const steps = places.slice(1).map((place, i) => {
      const before = places[i] ?? place;
      return Math.hypot(place.x - before.x, place.z - before.z);
    });
    const walked = Math.max(
      ...steps.slice(119).map((_, i) => steps.slice(i, i + 120).reduce((a, b) => a + b, 0)),
    );
    return { turns, walked };
  }

  it('does not turn on every tick, nor go to and fro, where neither way round is open', () => {
    const { turns, walked } = waiting(PASSAGE);

    // Before a wall once a second at most, and by chance when it chooses anew: twice a second in all,
    // where it turned on every tick. In no 2 s does it walk more than half a metre.
    expect(turns).toBeLessThanOrEqual(20);
    expect(walked).toBeLessThan(0.5);
  });

  it('still circles where there is room', () => {
    expect(waiting(new FakeWorld([])).walked).toBeGreaterThan(1);
  });
});
