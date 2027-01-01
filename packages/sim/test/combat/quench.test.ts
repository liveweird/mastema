// A skill that quenches puts out a flame from afar, and nobody is told (slice 8 of
// docs/milestones/m5.md).
import type { LightSource, RoomDoorway, Skill } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  awareness,
  type Box,
  burnableOf,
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
  barrel,
  BURNT,
  CAUGHT,
  FLOOR,
  LASTS,
  lightOn,
  burns as isBurning,
  type Options,
  pyre,
  scene as fireScene,
  SNUFF,
  spares,
  stageOf,
  WARMS,
} from './fire';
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
  const GROUND = slab(-10, 12, -6, 6, 0);

  it('a wall', () => {
    const world = new FakeWorld([GROUND, block(4, 4.3, -3, 3)]);

    expect(after({ lights: [lamp(8)], world })).toEqual([true]);
  });

  it.each([
    ['shut', true],
    ['open', false],
  ] as const)('a door that is %s: left burning %s', (door, burns) => {
    const walls: Box[] = [GROUND, block(4, 4.3, -6, -1), block(4, 4.3, 1, 6)];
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

// A Warrior with a lit torch sets the barrel a metre ahead of him alight, and a Rogue who stands
// 7 m off to one side of it puts it out (step 8 of docs/milestones/m8.md).
const KINDLER = 0;
const QUENCHER = 1;
const AT_SEVEN: Placed = { skills: [SNUFF], x: 1, z: -7 };
/** The Rogue asks for Snuff on the tick after the barrel has caught, and it is active 18 later. */
const ASKED = CAUGHT + 1;
const OUT = ASKED + 18;

const thing = (sim: Sim, place = 0) => burnableOf(sim, place) ?? expect.fail();

const kindled = (options?: Options, others: readonly Placed[] = [AT_SEVEN]): Sim =>
  fireScene([{}, ...others], options);

/** The Warrior lights the barrel, and the Rogue puts the circle at these places and asks. */
const LIGHT_AND_SNUFF = { 1: [interact(KINDLER)], [ASKED]: snuff(1, 0, QUENCHER) };

/** Steps to `until` and gives the ticks on which the thing stood in flames. */
function inFlames(
  sim: Sim,
  script: Readonly<Record<number, readonly Command[]>>,
  until: number,
): number[] {
  const ticks: number[] = [];
  while (sim.tick < until) {
    step(sim, script[sim.tick + 1] ?? []);
    if (stageOf(sim) === 'burning') ticks.push(sim.tick);
  }
  return ticks;
}

describe('a thing that burns in the circle', () => {
  it('is put out as the skill becomes active, and stands whole with the fuel that was left', () => {
    const sim = kindled();

    play(sim, LIGHT_AND_SNUFF, OUT - 1);
    expect(thing(sim)).toMatchObject({ stage: 'burning', fuel: LASTS - (OUT - 1 - CAUGHT) });
    play(sim, {}, OUT);

    // It has burnt on each tick from the one on which it caught to the last before this one.
    expect(thing(sim)).toMatchObject({
      stage: 'whole',
      since: OUT,
      fuel: LASTS - (OUT - CAUGHT),
      burned: OUT - CAUGHT,
      light: -1,
      warmth: 0,
    });
  });

  it('burns no longer in all than its fuel, for the Rogue puts it out and a hand lights it', () => {
    const sim = kindled();
    const again = OUT + 10;

    const ticks = inFlames(sim, { ...LIGHT_AND_SNUFF, [again]: [interact(KINDLER)] }, 600);

    expect(ticks).toHaveLength(LASTS);
    expect(thing(sim)).toMatchObject({ stage: 'burnt', fuel: 0, burned: LASTS });
  });

  it('is burnt where it is put out on the tick on which it would have burnt out', () => {
    const sim = kindled();

    play(sim, { 1: [interact(KINDLER)], [BURNT - 18]: snuff(1, 0, QUENCHER) }, BURNT);

    expect(thing(sim)).toMatchObject({ stage: 'burnt', since: BURNT, fuel: 0, light: -1 });
  });

  it('has all of its fuel where it is put out on the tick on which it caught', () => {
    const sim = kindled();

    play(sim, { 1: [interact(KINDLER)], [CAUGHT - 18]: snuff(1, 0, QUENCHER) }, CAUGHT);

    expect(sim.events.map(({ kind }) => kind)).toEqual(
      expect.arrayContaining(['ignited', 'putOut']),
    );
    expect(thing(sim)).toMatchObject({ stage: 'whole', since: CAUGHT, fuel: LASTS, burned: 0 });
  });

  it('sets nobody alight from that tick, and gives its light back', () => {
    const inIt: Placed = { stats: GOBLIN, x: 1.8, facing: 180 };
    const sim = kindled({}, [AT_SEVEN, inIt]) as RunningSim;

    play(sim, LIGHT_AND_SNUFF, OUT - 1);
    expect(sim.flames?.last[2]).toBe(OUT - 1);
    expect(spares(sim, 1).some(({ lit }) => lit)).toBe(true);
    play(sim, {}, OUT);

    // The one who stood in it burns on, and shines by his own.
    const on = spares(sim, 1).filter(({ lit }) => lit);
    expect(on.map(({ burnsOn }) => burnsOn)).toEqual([2]);
    play(sim, {}, OUT + 60);
    expect(sim.flames?.last[2]).toBe(OUT - 1);
  });

  it('warms nothing from that tick, and what it warmed keeps its heat, which cools', () => {
    const slow = barrel(1, 1.4, 0, { warms: 10 });
    const sim = kindled({ burnables: [barrel(1), slow] });
    const heat = () => thing(sim, 1).warmth * 600;

    play(sim, LIGHT_AND_SNUFF, OUT - 1);
    // It warms on each tick after the one on which the first caught.
    expect(heat()).toBeCloseTo(OUT - 1 - CAUGHT);
    play(sim, {}, OUT);
    expect(heat()).toBeCloseTo(OUT - 2 - CAUGHT);
    play(sim, {}, OUT + 5);
    expect(heat()).toBeCloseTo(OUT - 7 - CAUGHT);
    expect(stageOf(sim, 1)).toBe('whole');
  });

  it('has lost its own heat: beside a fire it needs the whole of the warming again', () => {
    // A pyre 1.4 m beyond it sets it alight without a hand.
    const sim = fireScene([{}, AT_SEVEN], { torches: [], lights: [pyre(2.4)] });
    const script = { [WARMS + 2]: snuff(1, 0, QUENCHER) };
    const out = WARMS + 2 + 18;

    play(sim, script, out);
    expect(thing(sim)).toMatchObject({ stage: 'whole', since: out });
    play(sim, {}, out + WARMS - 2);
    expect(stageOf(sim)).toBe('whole');
    play(sim, {}, out + WARMS - 1);

    const left = LASTS - (out - WARMS);
    expect(thing(sim)).toMatchObject({ stage: 'burning', since: out + WARMS - 1, fuel: left });
  });

  it.each<[string, Command]>([
    ['by a hand', interact(KINDLER)],
    ['by a torch that lands', { kind: 'drop', character: KINDLER }],
  ])('is lit again %s, and burns only for what was left', (_, command) => {
    const sim = kindled();
    play(sim, { ...LIGHT_AND_SNUFF, [OUT + 10]: [command] }, OUT + 9);
    const left = thing(sim).fuel;

    while (stageOf(sim) === 'whole') {
      expect(sim.tick).toBeLessThan(OUT + 200);
      step(sim, sim.tick === OUT + 9 ? [command] : []);
    }
    const { since } = thing(sim);
    play(sim, {}, since + left - 1);
    expect(stageOf(sim)).toBe('burning');
    play(sim, {}, since + left);

    expect(stageOf(sim)).toBe('burnt');
  });

  // The barrel's middle is 0.25 m from the middle of the circle.
  it.each([
    ['a light farther off', 0.6, ['whole'], true],
    ['a light nearer', 0.3, ['burning'], false],
    ['a light as near', 0.5, ['burning'], false],
  ])('is one flame in all with %s, the nearest to the middle', (_, z, stages, lampLit) => {
    const sim = kindled({ lights: [lamp(1, z)] });

    play(sim, { 1: [interact(KINDLER)], [ASKED]: snuff(1, 0.25, QUENCHER) }, OUT);

    expect([stageOf(sim)]).toEqual(stages);
    // The lamp is the second light, after the torch.
    expect(sim.lights[1]?.lit).toBe(lampLit);
  });

  it.each([
    ['as they stand', [0, 1]],
    ['listed the other way round', [1, 0]],
  ])('takes of two as near the first by where they stand, %s', (_, listed) => {
    const places = [barrel(1), barrel(1, 1)];
    const sim = kindled({ burnables: listed.map((place) => places[place] ?? expect.fail()) });
    // The second catches by the heat of the first.
    const asked = CAUGHT + WARMS + 10;

    play(sim, { 1: [interact(KINDLER)], [asked]: snuff(1, 0.5, QUENCHER) }, asked + 18);

    expect([0, 1].map((at) => stageOf(sim, listed.indexOf(at)))).toEqual(['whole', 'burning']);
  });

  it('is not put out through a wall', () => {
    const sim = kindled({ boxes: [FLOOR, block(-2, 4, -4.3, -4)] });

    play(sim, LIGHT_AND_SNUFF, OUT);

    expect(stageOf(sim)).toBe('burning');
  });

  it('is not put out from the floor above', () => {
    const above: Placed = { ...AT_SEVEN, y: 3 };
    const sim = kindled({ boxes: [FLOOR, slab(0, 2, -8, -6, 3)] }, [above]);

    play(sim, LIGHT_AND_SNUFF, OUT);

    expect(stageOf(sim)).toBe('burning');
  });

  it('is not put out by a skill that is broken off', () => {
    const hammer: Skill = { ...CLEAVE, id: 'hammer', windup: 0.2, interrupts: true };
    const smith: Placed = { stats: GOBLIN, x: 2.2, z: -7, facing: 180, skills: [hammer] };
    const sim = kindled({}, [AT_SEVEN, smith]);

    const events = play(
      sim,
      { 1: [interact(KINDLER)], [ASKED]: [...snuff(1, 0, QUENCHER), use(2, hammer)] },
      OUT + 5,
    );

    expect(ofKind(events, 'staggered')).toHaveLength(1);
    expect(ofKind(events, 'putOut')).toEqual([]);
    expect(stageOf(sim)).toBe('burning');
  });

  it.each([
    ['whole', {}, 'whole'],
    ['burnt', { 1: [interact(KINDLER)] }, 'burnt'],
  ])('is nothing to the skill where it is %s, which is paid for all the same', (_, lit, stage) => {
    const sim = kindled();
    const asked = BURNT + 10;
    play(sim, lit, asked - 1);

    const events = play(sim, { [asked]: snuff(1, 0, QUENCHER) }, asked + 20);

    const kinds = events.flatMap(({ kind }) => (kind === 'noticed' ? [] : [kind]));
    expect(kinds).toEqual(['skillStarted', 'committed']);
    expect(stageOf(sim)).toBe(stage);
    expect(energy(sim, QUENCHER)).toBeLessThan(WARRIOR.energy);
    expect(refusalOf(sim, QUENCHER, 'snuff')).toBe('cooldown');
  });

  // Two barrels 2 m apart, which share the light that stands by the first of them.
  const pair = (): Sim =>
    fireScene([{}, { z: 2 }, { ...AT_SEVEN, z: -5 }], {
      torches: ['lit', 'lit'],
      burnables: [barrel(1, 0, 0, { lasts: 6 }), barrel(1, 2, 0, { lasts: 6 })],
    });
  const snuffed = (sim: Sim, z: number): void => {
    play(sim, { 1: [interact(0), interact(1)], 120: snuff(1, z, 2) }, 137);
    expect(thing(sim, 0).light).toBe(thing(sim, 1).light);
    play(sim, {}, 200);
  };
  const swell = (sim: Sim): number | undefined => (sim as RunningSim).flames?.swell[0];
  const shared = (sim: Sim): RunningLight => lightIn(sim, 2);

  it('hands its light on to one that shared it, where it was the one by which that stood', () => {
    const sim = pair();

    snuffed(sim, 0);

    expect([stageOf(sim, 0), stageOf(sim, 1)]).toEqual(['whole', 'burning']);
    expect(shared(sim)).toMatchObject({ lit: true, position: { x: 1, z: 2 } });
    expect(thing(sim, 1).light).toBe(2);
    expect(swell(sim)).toBe(1);
  });

  it('makes the light shrink where it only shared it', () => {
    const sim = pair();

    snuffed(sim, 2);

    expect([stageOf(sim, 0), stageOf(sim, 1)]).toEqual(['burning', 'whole']);
    expect(shared(sim)).toMatchObject({ lit: true, position: { x: 1, z: 0 } });
    expect(swell(sim)).toBe(1);
  });

  it.each([[[1, 2]], [[2, 1]]])(
    'is put out by both of two who choose it on a tick, whoever is listed first: %j',
    (listed) => {
      const rogues: Placed[] = [AT_SEVEN, { ...AT_SEVEN, z: 7 }];
      const sim = kindled(
        {},
        listed.map((who) => rogues[who - 1] ?? {}),
      );

      const events = play(
        sim,
        { 1: [interact(0)], [ASKED]: [...snuff(1, 0, 1), ...snuff(1, 0, 2)] },
        OUT,
      );

      expect(ofKind(events, 'putOut').map(({ character, thing: of }) => [character, of])).toEqual([
        [1, 0],
        [2, 0],
      ]);
      // It burned no more for being put out twice.
      expect(thing(sim).burned).toBe(OUT - CAUGHT);
    },
  );

  it('is told as `putOut`, with no noise, and is news to nobody', () => {
    const listener: Placed = { stats: EARS, x: 1, z: -9, facing: 90 };
    const sim = kindled({}, [AT_SEVEN, listener]);
    play(sim, LIGHT_AND_SNUFF, OUT - 1);

    const events = play(sim, {}, OUT);

    expect(events.filter(({ kind }) => kind !== 'noticed')).toEqual([
      {
        kind: 'putOut',
        character: QUENCHER,
        thing: 0,
        noise: 0,
        at: { x: 1, y: 0, z: -7 },
        tick: OUT,
      },
    ]);
    play(sim, {}, OUT + 60);
    expect(awareness(sim, 2, QUENCHER)).toMatchObject({ stage: 'unaware', heard: false });
  });
});

describe('what Snuff still leaves', () => {
  it('is one who burns, with the circle on him, and the light on him', () => {
    const second: Placed = { ...AT_SEVEN, x: 2.5 };
    const inIt: Placed = { stats: GOBLIN, x: 1.8, facing: 180 };
    const sim = kindled({}, [AT_SEVEN, second, inIt]);
    const asked = CAUGHT + 40;
    // The first Rogue puts the barrel out once the goblin has caught, and he keeps a light.
    play(sim, { 1: [interact(0)], [asked]: snuff(1, 0, 1) }, asked + 20);
    expect([stageOf(sim), isBurning(sim, 3)]).toEqual(['whole', true]);
    expect(lightOn(sim, 3)?.lit).toBe(true);

    const events = play(sim, { [asked + 21]: snuff(1.8, 0, 2) }, asked + 50);

    expect(ofKind(events, 'putOut')).toEqual([]);
    expect(ofKind(events, 'quenched')).toEqual([]);
    expect(isBurning(sim, 3)).toBe(true);
    expect(lightOn(sim, 3)?.lit).toBe(true);
  });

  it('is a pyre', () => {
    const sim = fireScene([{}, { ...AT_SEVEN, x: 8, z: -7 }], {
      torches: [],
      lights: [pyre(8)],
    });

    const events = play(sim, { 1: snuff(8, 0, QUENCHER) });

    expect(lit(sim)[0]).toBe(true);
    expect(ofKind(events, 'quenched')).toEqual([]);
    expect(ofKind(events, 'putOut')).toEqual([]);
  });
});
