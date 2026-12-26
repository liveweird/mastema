// What tells a character of a foe that it does not notice itself: a call, an ally that fights and a
// light that it does not expect. docs/design/senses.md says the same in words.
import type { Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  type Command,
  createSim,
  describeSenses,
  type LightPlacement,
  type Sim,
  step,
} from '../../src';
import { seesSnuffable, senseHit } from '../../src/senses';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { gather, type Member, ORDERS } from '../brain/casts';
import { personalityOf } from '../brain/scenes';
import { CLEAVE, GOBLIN, placed, STAB, use, WARRIOR } from '../combat/fixtures';
import { RULES, source } from '../fixtures';
import { split } from './scenes';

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
/** One that sees only what is lit, and no flame. */
const BLIND = { ...GOBLIN, sight: { ...GOBLIN.sight, flame: 0 } };
const CALLER = 0;
const HEARER = 1;
const FOE = 2;
/** How far off a call is heard by such a goblin, in metres. */
const REACH = RULES.groups.call.reach * GOBLIN.hearing;

const run = (sim: Sim, ticks: number, ...commands: Command[]): void => {
  for (let tick = 0; tick < ticks; tick += 1) step(sim, tick === 0 ? commands : []);
};

const known = (sim: Sim, observer: number, other: number) => {
  const found = describeSenses(sim, observer).others[other];
  if (!found) throw new Error('It keeps nothing of itself');
  return found;
};

/** A caller at the origin, one who hears so far off, and a foe whom nobody notices. */
const band = (off: number, rest: Partial<Member> = {}): Member[] => [
  { stats: BLIND, skills: [SHOUT] },
  { stats: BLIND, x: off, facing: 90, ...rest },
  { stats: WARRIOR, x: -60, z: 40 },
];

describe.each(ORDERS)('listed %i, %i, %i: a call', (...listed) => {
  it('tells an ally of a foe, at the place of the caller and never of the foe', () => {
    const { sim, idOf } = gather(band(REACH - 0.5), listed);
    expect(known(sim, idOf(HEARER), idOf(FOE)).stage).toBe('unaware');

    run(sim, 12, use(idOf(CALLER), SHOUT));

    const told = known(sim, idOf(HEARER), idOf(FOE));
    expect(told).toMatchObject({ stage: 'suspicious', sense: 'sign', seen: false, heard: false });
    expect(told.place).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('moves only those who hear it', () => {
    const { sim, idOf } = gather(band(REACH + 0.5), listed);

    run(sim, 12, use(idOf(CALLER), SHOUT));

    expect(known(sim, idOf(HEARER), idOf(FOE))).toMatchObject({ stage: 'unaware', sense: 'none' });
  });

  // The foe is far beyond what any sense reaches: only the call tells of it.
  it.each([
    [REACH - 0.001, 'sign'],
    [REACH + 0.001, 'none'],
  ])('is heard %f m off and no further: %s', (off, sense) => {
    const { sim, idOf } = gather(band(off), listed);

    run(sim, 12, use(idOf(CALLER), SHOUT));

    expect(known(sim, idOf(HEARER), idOf(FOE))).toMatchObject({ sense });
  });

  it('says nothing to a foe but where the caller is', () => {
    const { sim, idOf } = gather(
      [
        { stats: BLIND, skills: [SHOUT] },
        { stats: WARRIOR, x: 20 },
        { stats: BLIND, x: -60 },
      ],
      listed,
    );

    run(sim, 12, use(idOf(0), SHOUT));

    expect(known(sim, idOf(1), idOf(0))).toMatchObject({ stage: 'suspicious', sense: 'hearing' });
    expect(known(sim, idOf(1), idOf(2)).stage).toBe('unaware');
  });
});

it('sends one event for one call, on the tick on which it works', () => {
  const { sim, idOf } = gather(band(REACH - 0.5));
  const ticks: number[] = [];
  for (let tick = 1; tick <= 60; tick += 1) {
    step(sim, tick === 1 ? [use(idOf(CALLER), SHOUT)] : []);
    for (const event of sim.events) if (event.kind === 'called') ticks.push(tick);
  }

  expect(ticks).toEqual([10]);
});

it('is heeded for ten seconds longer than any other sign', () => {
  /** How long the hearer stays suspicious after a call, or after a mere noise of the caller. */
  const lasts = (heeded: boolean): number => {
    const { sim, idOf } = gather(band(REACH - 0.5));
    run(sim, 10, use(idOf(CALLER), SHOUT));
    const record = (sim as RunningSim).senses[idOf(HEARER)]?.now[idOf(FOE)];
    if (!record) throw new Error('It keeps nothing');
    expect(record.heeds).toBe(sim.tick + 600);
    if (!heeded) record.heeds = 0;
    const from = sim.tick;
    while (record.stage === 'suspicious' && sim.tick < 5000) step(sim, []);
    return sim.tick - from;
  };

  expect(lasts(true) - lasts(false)).toBe(600);
});

it('a call does not lead astray one who notices the foe itself', () => {
  const { sim, idOf } = gather([
    { stats: BLIND, x: -12, skills: [SHOUT] },
    { stats: BLIND, facing: 0 },
    { stats: WARRIOR, x: 4, facing: 180 },
  ]);

  run(sim, 12, use(idOf(CALLER), SHOUT));

  const seen = known(sim, idOf(HEARER), idOf(FOE));
  expect(seen).toMatchObject({ seen: true, sense: 'sight' });
  expect(seen.place.x).toBe(4);
});

describe.each(ORDERS)('listed %i, %i, %i: an ally that fights', (...listed) => {
  /** The ally in plain sight, 5 m off, and the foe behind a wall. */
  const wall = new FakeWorld([{ centre: { x: 8, y: 1.5, z: 0 }, size: { x: 0.2, y: 3, z: 60 } }]);
  const cast: Member[] = [
    { stats: BLIND, x: 5 },
    { stats: { ...BLIND, hearing: 0 } },
    { stats: WARRIOR, x: 14 },
  ];

  it('is a sign at its place as soon as it is seen to strike', () => {
    const { sim, idOf } = gather(cast, listed, wall);
    run(sim, 30);
    expect(known(sim, idOf(1), idOf(2)).stage).toBe('unaware');

    run(sim, 2, use(idOf(0), STAB));

    const told = known(sim, idOf(1), idOf(2));
    expect(told).toMatchObject({ stage: 'suspicious', sense: 'sign' });
    expect(told.place.x).toBeCloseTo(5, 1);
  });

  it('is none to one who looks the other way', () => {
    const away = cast.map((one, who) => (who === 1 ? { ...one, facing: 180 } : one));
    const { sim, idOf } = gather(away, listed, wall);

    run(sim, 40, use(idOf(0), STAB));

    expect(known(sim, idOf(1), idOf(2)).stage).toBe('unaware');
  });
});

const TORCH = source({ putOut: { seconds: 0.5, noise: 4 } });
const lamp = (x: number, z: number, lit: boolean): LightPlacement => ({
  source: TORCH,
  position: { x, y: 1.5, z },
  lit,
});

describe.each(ORDERS)('listed %i, %i, %i: a light', (...listed) => {
  /** A goblin in the middle, an ally and a foe, both far off and out of its sight. */
  const cast: Member[] = [{}, { x: -60 }, { stats: WARRIOR, x: 60 }].map((one) => ({
    stats: GOBLIN,
    ...one,
  }));
  const start = (lights: LightPlacement[]) => gather(cast, listed, undefined, 1, lights);

  it('that is lit anew is a sign at its place, and one that burned from the start is none', () => {
    const { sim, idOf } = start([lamp(6, 0, true), lamp(0, 7, false)]);
    run(sim, 30);
    expect(known(sim, idOf(0), idOf(2)).stage).toBe('unaware');

    const dark = (sim as RunningSim).lights[1];
    if (!dark) throw new Error('There is no such light');
    dark.lit = true;
    dark.litBy = idOf(2);
    run(sim, 2);

    const told = known(sim, idOf(0), idOf(2));
    expect(told).toMatchObject({ stage: 'suspicious', sense: 'sign' });
    expect(told.place).toEqual({ x: 0, y: 1.5, z: 7 });
    expect(known(sim, idOf(0), idOf(1)).stage).toBe('unaware');
  });

  it('that an ally lit is none', () => {
    const { sim, idOf } = start([lamp(0, 7, false)]);
    const dark = (sim as RunningSim).lights[0];
    if (!dark) throw new Error('There is no such light');
    run(sim, 5);
    dark.lit = true;
    dark.litBy = idOf(1);
    run(sim, 5);

    expect(known(sim, idOf(0), idOf(2)).stage).toBe('unaware');
  });
});

describe('a light that could be put out', () => {
  const place = { x: 0, y: 0, z: 0, seconds: 0 };
  /** Lights it at tick 6 and says from when on, and until when, the goblin knows of it. */
  const times = (thing: LightPlacement, reaction = 0): number[] => {
    const { sim } = gather(
      [
        {
          stats: { ...GOBLIN, speed: { sneak: 0, walk: 0, run: 0 } },
          personality: personalityOf({ reaction }),
        },
        { stats: WARRIOR, x: 60 },
      ],
      undefined,
      undefined,
      1,
      [thing],
    );
    const light = (sim as RunningSim).lights[0];
    if (!light) throw new Error('There is no light');
    const ticks: number[] = [];
    for (let tick = 1; tick <= 60; tick += 1) {
      if (tick === 6) Object.assign(light, { lit: true, litBy: 1 });
      if (tick === 40) light.lit = false;
      step(sim, []);
      if (seesSnuffable(sim as RunningSim, 0, place)) ticks.push(tick);
    }
    return ticks;
  };

  it('is known one tick late to one without a reaction, and so is that it went out', () => {
    const ticks = times(lamp(5, 1, false));
    expect([ticks[0], ticks.at(-1), ticks.length]).toEqual([7, 40, 34]);
    expect(place).toMatchObject({ x: 5, y: 1.5, z: 1 });
  });

  it('is known one reaction late, and so is that it went out', () => {
    const ticks = times(lamp(5, 1, false), 0.2);
    expect([ticks[0], ticks.at(-1), ticks.length]).toEqual([18, 51, 34]);
  });

  it('is none when nobody can put it out', () => {
    expect(times({ ...lamp(5, 1, false), source: source({ putOut: null }) })).toEqual([]);
  });
});

it('a skill that harms nobody is no fight', () => {
  const { sim, idOf } = gather([
    {
      stats: BLIND,
      x: 5,
      skills: [{ ...CLEAVE, id: 'hold', harm: 'none', aim: { kind: 'self' } }],
    },
    { stats: { ...BLIND, hearing: 0 } },
    { stats: WARRIOR, x: 60 },
  ]);

  run(sim, 5, { kind: 'use', character: idOf(0), skill: 'hold' });

  expect(known(sim, idOf(1), idOf(2)).stage).toBe('unaware');
});

it('an ally that staggers is a sign as well', () => {
  const { sim, idOf } = gather([
    { stats: BLIND, x: 5 },
    { stats: { ...BLIND, hearing: 0 } },
    { stats: WARRIOR, x: 60 },
  ]);
  const fighter = (sim as RunningSim).combat[idOf(0)];
  if (!fighter) throw new Error('There is no fighter');
  Object.assign(fighter, { action: 'stagger', until: 30 });

  run(sim, 5);

  expect(known(sim, idOf(1), idOf(2)).stage).toBe('suspicious');
});

describe('of several signs at once', () => {
  const FAR = { stats: WARRIOR, x: -70 };

  it('the nearer of two calls counts, whoever is listed first', () => {
    for (const listed of [
      [0, 1, 2, 3],
      [1, 0, 3, 2],
    ]) {
      const { sim, idOf } = gather(
        [
          { stats: BLIND, x: 20, skills: [SHOUT] },
          { stats: BLIND, x: -9, skills: [SHOUT] },
          { stats: BLIND, facing: 90 },
          FAR,
        ],
        listed,
      );

      run(sim, 12, use(idOf(0), SHOUT), use(idOf(1), SHOUT));

      expect(known(sim, idOf(2), idOf(3)).place.x).toBe(-9);
    }
  });

  it('a call goes before a fight', () => {
    const { sim, idOf } = gather([
      { stats: BLIND, x: 5 },
      { stats: BLIND, x: -15, skills: [SHOUT] },
      { stats: BLIND },
      FAR,
    ]);

    run(sim, 10, use(idOf(0), STAB), use(idOf(1), SHOUT));

    const told = known(sim, idOf(2), idOf(3));
    expect(told.place.x).toBe(-15);
    expect(told.heeds).toBe(sim.tick + 600);
  });
});

describe('a call is answered', () => {
  const heedsOf = (sim: Sim) => known(sim, HEARER, FOE).heeds;

  it('once the hearer has found the foe', () => {
    const { sim } = gather(band(12));
    run(sim, 12, use(CALLER, SHOUT));
    expect(heedsOf(sim)).toBeGreaterThan(sim.tick);
    const foe = (sim as RunningSim).characters[FOE];
    if (!foe) throw new Error('There is no foe');
    Object.assign(foe.position, { x: 12, z: 4 });

    run(sim, 90);

    expect(known(sim, HEARER, FOE).stage).toBe('alerted');
    expect(heedsOf(sim)).toBe(0);
  });

  it('once the foe has hit it', () => {
    const { sim } = gather(band(12));
    run(sim, 12, use(CALLER, SHOUT));

    senseHit(sim as RunningSim, HEARER, FOE);

    expect(known(sim, HEARER, FOE)).toMatchObject({ stage: 'alerted', heeds: 0 });
  });
});

// The caller and the one who hears stand in the line of the doorway, between them.
describe('a call through a doorway', () => {
  it.each([
    ['as far as through the air through an open one', 'open', REACH - 0.5, true],
    ['the muffle less far through a shut one', 'shut', REACH - 10 - 0.5, true],
    ['no farther through a shut one', 'shut', REACH - 10 + 0.5, false],
  ] as const)('carries %s', (_what, door, off, heard) => {
    const sim = createSim({
      ...split(5, door),
      seed: 1,
      world: new FakeWorld([]),
      lights: [],
      rules: RULES,
      characters: band(off).map((member) => placed(member)),
    });

    run(sim, 12, use(CALLER, SHOUT));

    expect(known(sim, HEARER, FOE).stage).toBe(heard ? 'suspicious' : 'unaware');
  });
});
