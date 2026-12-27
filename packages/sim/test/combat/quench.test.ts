// A skill that quenches puts out a flame from afar, and nobody is told (slice 8 of
// docs/milestones/m5.md).
import type { LightSource, RoomDoorway, Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  awareness,
  type Box,
  type CharacterSpawn,
  type Command,
  createSim,
  describeSenses,
  type IWorldQuery,
  type LightPlacement,
  lightLevelAt,
  refusalOf,
  type Sim,
  type SimEvent,
  type SimRules,
  step,
} from '../../src';
import type { RunningLight, RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { GOBLINS, meeting, viewOf } from '../brain/scenes';
import { effect } from '../effects/fixtures';
import { open, source } from '../fixtures';
import { block, slab } from '../walks';
import {
  aim,
  CLEAVE,
  energy,
  GOBLIN,
  LUNGE,
  ofKind,
  type Placed,
  placed,
  RULES,
  STAB,
  use,
  WARRIOR,
} from './fixtures';

const SNUFF: Skill = {
  ...CLEAVE,
  id: 'snuff',
  name: 'Snuff',
  aim: { kind: 'circle', radius: 0.6, range: 8 },
  windup: 0.3,
  active: 0.05,
  recovery: 0.3,
  energy: 10,
  damage: 0,
  guardCost: 0,
  stagger: 0,
  cooldown: 4,
  walkShare: 0,
  harm: 'none',
  quenches: true,
};

/** A Snuff that is asked for on tick 1 is active on this one. */
const GOES_OUT = 19;

const NO_SIGHT = { cone: 0, lit: 0, dark: 0, around: 0, flame: 0, readsLate: 0 };
/** It knows nothing but what it hears. */
const EARS = { ...GOBLIN, sight: NO_SIGHT, hearing: 1 };

/** One whose skill is Snuff, at the origin. */
const ROGUE: Placed = { skills: [SNUFF] };

const lamp = (x: number, z = 0, y = 1.5, of: LightSource = source()): LightPlacement => ({
  source: of,
  position: { x, y, z },
});

interface Setting {
  readonly lights: readonly LightPlacement[];
  readonly characters?: readonly Placed[];
  /** By the place of a character: how high its feet are. */
  readonly feet?: readonly number[];
  readonly world?: IWorldQuery;
  readonly doorways?: readonly RoomDoorway[];
  readonly rules?: SimRules;
}

function scene({
  lights,
  characters = [ROGUE],
  feet = [],
  world = open,
  doorways,
  rules = RULES,
}: Setting): Sim {
  return createSim({
    seed: 1,
    world,
    lights,
    rules,
    ...(doorways ? { doorways } : {}),
    characters: characters.map((one, place): CharacterSpawn => {
      const spawn = placed(one);
      return { ...spawn, position: { ...spawn.position, y: feet[place] ?? 0 } };
    }),
  });
}

type Told = SimEvent & { tick: number };

/** Steps to the tick `until`, with the commands of each tick, and gives what happened. */
function play(sim: Sim, script: Readonly<Record<number, readonly Command[]>>, until = 40): Told[] {
  const events: Told[] = [];
  while (sim.tick < until) {
    step(sim, script[sim.tick + 1] ?? []);
    for (const event of sim.events) events.push({ ...event, tick: sim.tick });
  }
  return events;
}

/** Character `id` places the circle there and asks for Snuff. */
const snuff = (x: number, z = 0, id = 0, skill: Skill = SNUFF): Command[] => [
  aim(id, x, z),
  use(id, skill),
];

const interact = (character: number): Command => ({ kind: 'interact', character });

const lightIn = (sim: Sim, place = 0): RunningLight => {
  const light = (sim as RunningSim).lights[place];
  if (!light) throw new Error('There is no such light');
  return light;
};

const lit = (sim: Sim): boolean[] => sim.lights.map((light) => light.lit);

/** Snuffs the only circle of one at the origin and says which lights are left burning. */
function after(setting: Setting, x = 8, z = 0): boolean[] {
  const sim = scene(setting);
  play(sim, { 1: snuff(x, z) });
  return lit(sim);
}

describe('a flame 8 m off', () => {
  it('goes out on the tick on which the skill becomes active', () => {
    const sim = scene({ lights: [lamp(8)] });
    const under = { x: 8, y: 0.1, z: 0 };

    const before = play(sim, { 1: snuff(8) }, GOES_OUT - 1);
    expect(ofKind(before, 'quenched')).toEqual([]);
    expect(lightLevelAt(sim, under)).toBeGreaterThan(0.9);

    const events = play(sim, {}, GOES_OUT);

    expect(events).toEqual([
      {
        kind: 'quenched',
        character: 0,
        light: 0,
        noise: 0,
        at: { x: 0, y: 0, z: 0 },
        tick: GOES_OUT,
      },
    ]);
    expect(lightIn(sim)).toMatchObject({ lit: false, brightness: 0 });
    expect(lightLevelAt(sim, under)).toBe(0);
  });

  it('is news to nobody, who sees it or stands by the one who did it', () => {
    // The first looks at the flame and has its side to the Rogue. The second only listens, 2 m off.
    const sim = scene({
      lights: [lamp(8)],
      characters: [ROGUE, { stats: GOBLIN, x: 8, z: 3, facing: 270 }, { stats: EARS, z: 2 }],
    });
    play(sim, {}, 1);
    expect(describeSenses(sim, 1).lights[0]?.expected).toBe(true);

    play(sim, { 2: snuff(8) }, 90);

    expect(lit(sim)).toEqual([false]);
    // It has seen that the light is out, and reckons with that.
    expect(describeSenses(sim, 1).lights[0]).toMatchObject({ expected: false, tick: 0 });
    expect([awareness(sim, 1, 0).stage, awareness(sim, 2, 0).stage]).toEqual([
      'unaware',
      'unaware',
    ]);
  });

  it('makes no noise at all, where the same flame put out by hand is heard', () => {
    const noises = (who: Placed, commands: readonly Command[]) => {
      const sim = scene({
        lights: [lamp(1)],
        characters: [who, { stats: EARS, z: 3 }],
      });
      let loudest = 0;
      let heard = false;
      let told: number | null = null;
      play(sim, {}, 1);
      while (sim.tick < 60) {
        step(sim, sim.tick === 1 ? commands : []);
        loudest = Math.max(loudest, sim.characters[0]?.noise ?? 0);
        heard ||= awareness(sim, 1, 0).heard;
        for (const event of ofKind(sim.events, 'quenched')) told = event.noise;
      }
      return { out: !lightIn(sim).lit, loudest, heard, told };
    };

    expect(noises(ROGUE, snuff(1))).toEqual({ out: true, loudest: 0, heard: false, told: 0 });
    expect(noises({}, [interact(0)])).toEqual({ out: true, loudest: 4, heard: true, told: 4 });
  });

  it('is as loud as its skill: one that harms and is not quiet is heard', () => {
    const loud: Skill = { ...SNUFF, id: 'douse', harm: 'slash' };
    const sim = scene({ lights: [lamp(8)], characters: [{ skills: [loud] }] });

    const events = play(sim, { 1: snuff(8, 0, 0, loud) });

    expect(ofKind(events, 'quenched')).toMatchObject([{ noise: RULES.senses.noise.fighting }]);
  });
});

describe('the work of a hand says how far it is heard', () => {
  const rules: SimRules = {
    ...RULES,
    combat: {
      ...RULES.combat,
      torch: { ...RULES.combat.torch, putOut: { seconds: 0.6, noise: 7 } },
    },
  };

  it('by the source of a light in its place, to put it out and to light it', () => {
    const of = source({ putOut: { seconds: 0.5, noise: 3 }, kindle: { seconds: 0.5, noise: 5 } });
    const sim = scene({
      lights: [
        lamp(1, 0, 1.5, of),
        { source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: 0 },
      ],
      characters: [{}],
      rules,
    });

    const out = play(sim, { 1: [interact(0)] });
    const again = play(sim, { 41: [interact(0)] }, 80);

    expect(ofKind(out, 'quenched')).toMatchObject([{ light: 0, noise: 3 }]);
    expect(ofKind(again, 'kindled')).toMatchObject([{ light: 0, noise: 5 }]);
  });

  it('by the rules for a torch that is stamped out on the floor', () => {
    const sim = scene({
      lights: [{ source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: 0 }],
      characters: [{ x: 6 }, { stats: GOBLIN, x: 1, facing: 180 }],
      rules,
    });
    Object.assign(lightIn(sim), { carriedBy: null });
    Object.assign(lightIn(sim).position, { x: 0.3, y: 0.3, z: 0 });

    const events = play(sim, { 1: [interact(1)] }, 50);

    expect(ofKind(events, 'quenched')).toMatchObject([{ character: 1, noise: 7 }]);
  });
});

describe('a flame is not put out through', () => {
  const FLOOR = slab(-10, 12, -6, 6, 0);

  it('a wall', () => {
    const world = new FakeWorld([FLOOR, block(4, 4.3, -3, 3)]);

    expect(after({ lights: [lamp(8)], world })).toEqual([true]);
  });

  it.each([
    ['shut', true],
    ['open', false],
  ] as const)('a door that is %s: left burning %s', (door, burns) => {
    const walls: Box[] = [FLOOR, block(4, 4.3, -6, -1), block(4, 4.3, 1, 6)];
    const doorway: RoomDoorway = {
      centre: { x: 4.15, y: 1.5, z: 0 },
      size: { x: 0.3, y: 3, z: 2.1 },
      between: [0, 1],
      door,
    };

    expect(after({ lights: [lamp(8)], world: new FakeWorld(walls), doorways: [doorway] })).toEqual([
      burns,
    ]);
  });

  // He stands on a gallery 3 m up, and the flame is 0.4 m below its floor.
  it.each([
    ['the floor under his feet', 12, true],
    ['the open air beyond its rim', 1, false],
  ])('%s', (_, rim, burns) => {
    const gallery: Box = {
      centre: { x: (rim - 1) / 2, y: 2.9, z: 0 },
      size: { x: rim + 1, y: 0.2, z: 6 },
    };
    const world = new FakeWorld([gallery]);

    expect(after({ lights: [lamp(8, 0, 2.6)], feet: [3], world })).toEqual([burns]);
  });
});

describe('a flame is of the floor of the circle', () => {
  // As high and as low as a hand gets: 2.5 m above the feet and 0.5 m below them.
  it.each([
    [0.3, false],
    [1.7, false],
    [2.5, false],
    [2.6, true],
    [4.9, true],
  ])('at %s m over it: left burning %s', (height, burns) => {
    expect(after({ lights: [lamp(8, 0, height)] })).toEqual([burns]);
  });

  it.each([
    [2.5, false],
    [2.4, true],
    [1.7, true],
  ])('for one on the floor above, a flame %s m up burns on: %s', (height, burns) => {
    const world = new FakeWorld([slab(-1, 1, -1, 1, 3)]);

    expect(after({ lights: [lamp(8, 0, height)], feet: [3], world })).toEqual([burns]);
  });
});

describe('what a skill cannot put out', () => {
  const wide: Skill = { ...SNUFF, aim: { kind: 'circle', radius: 3, range: 8 } };
  const rogue: Placed = { skills: [wide] };
  const torch = (carriedBy: number, of = source()): LightPlacement => ({
    source: of,
    position: { x: 0, y: 0, z: 0 },
    carriedBy,
  });

  it.each([
    ['a goblin', GOBLIN],
    ['one of his own side', WARRIOR],
  ])('is a torch in the hand of %s', (_, stats) => {
    const sim = scene({ lights: [torch(1)], characters: [rogue, { stats, x: 8 }] });

    const events = play(sim, { 1: snuff(8, 0, 0, wide) });

    expect(lit(sim)).toEqual([true]);
    expect(ofKind(events, 'quenched')).toEqual([]);
  });

  it('is his own torch', () => {
    const sim = scene({ lights: [torch(0)], characters: [rogue] });

    play(sim, { 1: snuff(0.3, 0, 0, wide) });

    expect(lit(sim)).toEqual([true]);
  });

  it('is a torch in flight', () => {
    const sim = scene({
      lights: [torch(1)],
      characters: [rogue, { x: 8, z: -5, facing: 90 }],
    });

    const events = play(sim, {
      1: [...snuff(8, 0, 0, wide), aim(1, 8, 4), { kind: 'throw', character: 1 }],
    });

    // It was over the circle as the skill became active, and came down later.
    expect(ofKind(events, 'quenched')).toEqual([]);
    expect(lit(sim)).toEqual([true]);
  });

  it('is a flame that is never put out', () => {
    expect(after({ lights: [lamp(8, 0, 1, source({ putOut: null }))] })).toEqual([true]);
  });

  it('is a flame that is out already', () => {
    const sim = scene({ lights: [{ ...lamp(8), lit: false }] });

    const events = play(sim, { 1: snuff(8) });

    expect(ofKind(events, 'quenched')).toEqual([]);
  });
});

describe('a torch that lies on the floor is put out', () => {
  it.each([
    ['of his own side', WARRIOR, source()],
    ['of the other side', GOBLIN, source()],
    // Once held it is put out as the rules say of torches, as a hand does.
    ['whatever its source says of putting it out', GOBLIN, source({ putOut: null })],
  ])('%s', (_, stats, of) => {
    const sim = scene({
      lights: [{ source: of, position: { x: 0, y: 0, z: 0 }, carriedBy: 1 }],
      characters: [ROGUE, { stats, x: 7.8, z: 0.2, facing: 0 }],
    });

    const events = play(sim, { 1: [...snuff(8), { kind: 'drop', character: 1 }] });

    expect(ofKind(events, 'quenched')).toMatchObject([{ light: 0, noise: 0 }]);
    expect(lit(sim)).toEqual([false]);
  });

  it.each([[[0, 1]], [[1, 0]]])(
    'also one that is let go on that very tick, whoever is listed first: %j',
    (listed) => {
      const cast: Placed[] = [ROGUE, { x: 7.8, z: 0.2 }];
      const idOf = (who: number): number => listed.indexOf(who);
      const sim = scene({
        lights: [{ source: source(), position: { x: 0, y: 0, z: 0 }, carriedBy: idOf(1) }],
        characters: listed.map((who) => cast[who] ?? {}),
      });

      play(sim, {
        1: snuff(8, 0, idOf(0)),
        [GOES_OUT]: [{ kind: 'drop', character: idOf(1) }],
      });

      expect(lit(sim)).toEqual([false]);
    },
  );
});

describe('the circle', () => {
  it('puts out one flame, the nearest to its middle', () => {
    expect(after({ lights: [lamp(8.4), lamp(7.8), lamp(8, 0.5)] })).toEqual([true, false, true]);
  });

  it.each([
    [0.3, -0.3],
    [-0.3, 0.3],
  ])('takes of two as near the one listed first: at %s and %s', (first, second) => {
    expect(after({ lights: [lamp(8, first), lamp(8, second)] })).toEqual([false, true]);
  });

  it.each([
    [0.59, false],
    [0.61, true],
  ])('reaches %s m from its middle: left burning %s', (off, burns) => {
    expect(after({ lights: [lamp(8, off)] })).toEqual([burns]);
  });

  it.each([
    [8.5, false],
    [8.7, true],
  ])('is pulled in to its range, so a flame at %s m burns on: %s', (x, burns) => {
    expect(after({ lights: [lamp(x)] }, 20)).toEqual([burns]);
  });

  it('with no flame in it is paid for all the same, and nothing is refused', () => {
    const sim = scene({ lights: [lamp(8)] });
    play(sim, { 1: [aim(0, 4, 0)] }, 1);
    expect(refusalOf(sim, 0, 'snuff')).toBeNull();

    const events = play(sim, { 2: snuff(4) });

    expect(events.map(({ kind }) => kind)).toEqual(['skillStarted', 'committed']);
    expect(lit(sim)).toEqual([true]);
    expect(energy(sim)).toBeLessThan(WARRIOR.energy);
    expect(refusalOf(sim, 0, 'snuff')).toBe('cooldown');
  });
});

describe('a skill that is broken off before it is active', () => {
  it('puts nothing out', () => {
    const hammer: Skill = { ...CLEAVE, id: 'hammer', windup: 0.2, interrupts: true };
    const sim = scene({
      lights: [lamp(8)],
      characters: [ROGUE, { stats: GOBLIN, x: 1.2, facing: 180, skills: [hammer] }],
    });

    const events = play(sim, { 1: [...snuff(8), use(1, hammer)] });

    expect(ofKind(events, 'staggered')).toHaveLength(1);
    expect(lit(sim)).toEqual([true]);
  });
});

it('a channelled one puts out one flame, as it becomes active', () => {
  const held: Skill = {
    ...SNUFF,
    timing: 'channelled',
    active: 1,
    channel: { every: 0.5, energy: 0 },
  };
  const sim = scene({ lights: [lamp(8), lamp(8, 0.3)], characters: [{ skills: [held] }] });

  const events = play(sim, { 1: snuff(8, 0, 0, held) }, 120);

  expect(ofKind(events, 'quenched')).toMatchObject([{ light: 0, tick: GOES_OUT }]);
});

describe('two who quench on one tick', () => {
  it.each([[[0, 1]], [[1, 0]]])(
    'judge the flames as they stood, whoever is listed first: %j',
    (listed) => {
      // For each of the two the flame at 8, 0 is the nearest to his circle.
      const cast: Placed[] = [ROGUE, { ...ROGUE, z: 1 }];
      const circles = [0.05, 0.1];
      const sim = scene({
        lights: [lamp(8), lamp(8, 0.5)],
        characters: listed.map((who) => cast[who] ?? {}),
      });

      const events = play(sim, {
        1: listed.flatMap((who, id) => snuff(8, circles[who] ?? 0, id)),
      });

      expect(lit(sim)).toEqual([false, true]);
      expect(
        ofKind(events, 'quenched').map(({ character, light }) => [listed[character], light]),
      ).toEqual(listed.map((who) => [who, 0]));
    },
  );
});

describe('a skill that harms nobody, gives nothing and looses nothing', () => {
  /** A goblin under the flame, who knows nothing but what he hears. */
  function underIt(skill: Skill) {
    const sim = scene({
      lights: [lamp(1.5)],
      characters: [{ skills: [skill] }, { stats: EARS, x: 1.5, facing: 180 }],
      rules: { ...RULES, effects: { blinded: effect('blinded', { lasts: 3 }) } },
    });
    const near: Skill = { ...skill, aim: { kind: 'circle', radius: 0.6, range: 8 } };
    const events = play(sim, { 1: snuff(1.5, 0, 0, near) }).filter(
      ({ kind }) => kind !== 'noticed',
    );
    return { sim, events };
  }

  it('hits nobody in its circle, who hears and knows nothing', () => {
    const { sim, events } = underIt(SNUFF);

    expect(events.map(({ kind }) => kind)).toEqual(['skillStarted', 'committed', 'quenched']);
    expect(awareness(sim, 1, 0).stage).toBe('unaware');
  });

  it('is not one that gives an effect, which hits', () => {
    const sand: Skill = { ...SNUFF, gives: [{ effect: 'blinded', on: 'hit' }] };

    const { events } = underIt(sand);

    expect(ofKind(events, 'hit')).toMatchObject([{ character: 1, damage: 0 }]);
  });
});

describe('a brain with a skill that only quenches', () => {
  const lights = [lamp(5, 0, 2), lamp(3, 1, 2)];

  it('counts it among no moves and no cares, its own or those of another', () => {
    const { sim, goblin, warrior } = meeting({
      lights,
      skills: [SNUFF],
      goblin: { skills: [SNUFF, STAB, LUNGE] },
      warrior: { skills: [CLEAVE, SNUFF] },
    });
    step(sim);
    const view = viewOf(sim, goblin);

    expect(view.own.moves.map(({ id }) => id)).toEqual([STAB.id, LUNGE.id]);
    expect(view.own.cares).toEqual([]);
    expect(view.others.find(({ id }) => id === warrior)?.moves.map(({ id }) => id)).toEqual([
      CLEAVE.id,
    ]);
  });

  it.each([
    ['beside its blows', [SNUFF, STAB, LUNGE]],
    ['and no other', [SNUFF]],
  ])('never uses it, %s', (_, skills) => {
    let blows = 0;
    for (let seed = 1; seed <= 10; seed += 1) {
      const { sim, goblin } = meeting({
        seed,
        lights,
        personality: { ...GOBLINS, randomness: 1 },
        goblin: { skills },
        warrior: { stats: { ...WARRIOR, health: 999 } },
      });
      const used = ofKind(play(sim, {}, 600), 'skillStarted')
        .filter(({ character }) => character === goblin)
        .map(({ skill }) => skill);

      expect(used).not.toContain('snuff');
      blows += used.length;
    }
    // With blows of its own it does fight here.
    expect(blows > 0).toBe(skills.length > 1);
  });
});
