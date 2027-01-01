// A lit torch in the hand of one that a brain commands, a bearer (step 11 of docs/milestones/m8.md):
// what it does to him and to those about him, and what it sets alight, which is what any torch does.
// docs/design/light.md and senses.md say the rules in words, and tests/bearer.test.ts asks them with
// the numbers of content/.
import type { Character, RoomDoorway } from '@mastema/contracts';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  burnableOf,
  type Command,
  createSim,
  describeSenses,
  handOf,
  isAlight,
  type LightPlacement,
  refusalOf,
  type Sim,
  type SimEvent,
  step,
} from '../../src';
import { spill } from '../../src/burnables';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { barrel, boxOf, doorThing, FLOOR, interact, pyre, SCORCHING, SNUFF } from '../combat/fire';
import { CLEAVE, GOBLIN, ofKind, type Placed, placed, WARRIOR } from '../combat/fixtures';
import { OILED, pool } from '../combat/oil';
import { RUNS, source, spawn } from '../fixtures';
import { known, sceneOf } from '../senses/scenes';
import { block } from '../walks';
import {
  fc as scripts,
  givenTo,
  GOBLINS,
  meeting,
  mindOf,
  only,
  ordersOf,
  personalityOf,
  runFor,
  script,
  seeds,
  type Setting,
  tell,
  viewOf,
} from './scenes';

/** The ticks of the reaction of a goblin here. */
const REACTION = 12;
/** Where the torch of a goblin at the origin who faces +x comes down. */
const LIES = { x: 0.2, y: 0.3, z: -0.2 };

/** Light enough to see by, which no hand can put out. */
const LAMP: readonly LightPlacement[] = [
  {
    source: source({ reach: 100, putOut: null, kindle: null }),
    position: { x: 0, y: 2, z: 0 },
  },
];

const torch = (carriedBy: number): LightPlacement => ({
  source: source(),
  position: { x: 0, y: 1.5, z: 0 },
  carriedBy,
});

const running = (sim: Sim): RunningSim => sim as RunningSim;
const positionOf = (sim: Sim, id: number) => sim.characters[id]?.position ?? expect.fail();

type Told = (SimEvent & { tick: number })[];

/** Steps so many ticks, with commands on the first, and gives what happened. */
function told(sim: Sim, ticks: number, commands: readonly Command[] = []): Told {
  const events: Told = [];
  for (let tick = 0; tick < ticks; tick += 1) {
    step(sim, tick === 0 ? commands : []);
    events.push(...sim.events.map((event) => ({ ...event, tick: sim.tick })));
  }
  return events;
}

/** A goblin at the origin who thinks and holds a torch, facing +x, and a Warrior. */
function bearing({ goblinFirst = false, lights = [], ...setting }: Setting = {}) {
  return meeting({
    rules: SCORCHING,
    goblinFirst,
    lights: [torch(goblinFirst ? 0 : 1), ...lights],
    ...setting,
  });
}

describe.each([false, true])('a bearer who is listed first: %s', (goblinFirst) => {
  it('lets it fall where he stands on the first tick on which he is alerted, and it burns on', () => {
    const { sim, goblin } = bearing({ goblinFirst, lights: LAMP });
    let alerted = 0;
    let fell = 0;
    while (sim.tick < 180) {
      step(sim);
      if (mindOf(sim, goblin).stage === 'alerted') alerted ||= sim.tick;
      if (ofKind(sim.events, 'dropped').length > 0) fell = sim.tick;
    }

    expect(alerted).toBeGreaterThan(0);
    expect(fell).toBe(alerted);
    expect(sim.lights[0]).toMatchObject({ lit: true, carriedBy: null, lastCarrier: goblin });
    for (const axis of ['x', 'y', 'z'] as const) {
      // No brain throws one: it lies where he stood.
      expect(sim.lights[0]?.position[axis]).toBeCloseTo(LIES[axis]);
    }
  });

  it('keeps it on the ticks on which he runs out of the flames', () => {
    // Behind him and out of his sight, so that he is alerted only when the test says so.
    const { sim, goblin, warrior } = bearing({
      goblinFirst,
      lights: [...LAMP, pyre(0)],
      warrior: { x: -20 },
    });
    told(sim, REACTION);
    expect(sim.lights[0]?.carriedBy).toBe(goblin);

    let ran = 0;
    let fell: number | null = null;
    while (sim.tick < 60 && fell === null) {
      tell(sim, 'alerted', positionOf(sim, warrior), goblin, warrior);
      const flames = viewOf(sim, goblin).own.flames;
      step(sim);
      const inFlames = flames.tick === sim.tick - 1;
      if (ofKind(sim.events, 'dropped').length > 0) {
        fell = Math.hypot(positionOf(sim, goblin).x, positionOf(sim, goblin).z);
        expect(inFlames).toBe(false);
      } else if (inFlames) ran += 1;
    }

    expect(ran).toBeGreaterThan(3);
    expect(fell).toBeGreaterThan(0.9);
  });

  it('keeps it on the ticks on which he runs out of the distance that he keeps from a fire', () => {
    const shy: Character = { ...GOBLIN, fearsFire: { keeps: 3, near: 5, fear: 0.25 } };
    const thing = barrel(2, 0, 0, { lasts: 20 });
    const { sim, goblin, warrior } = bearing({
      goblinFirst,
      lights: LAMP,
      goblin: { stats: shy },
      warrior: { x: -20 },
      burnables: [thing],
      boxes: [FLOOR, boxOf(thing)],
      world: new FakeWorld([FLOOR, boxOf(thing)]),
    });
    // The doing of his own side, which he knows without looking, once he has had his reaction.
    running(sim).burnables?.by.fill(goblin);
    running(sim).burnables?.stage.fill('burning');
    running(sim).burnables?.since.fill(1);
    const far = (): number => Math.hypot(positionOf(sim, goblin).x - 2, positionOf(sim, goblin).z);
    // Unaware until he knows the fire, or he would have let go before it.
    while (viewOf(sim, goblin).seen.count === 0 && sim.tick < 60) step(sim);
    expect(sim.lights[0]?.carriedBy).toBe(goblin);

    let held = 0;
    let fell = 0;
    while (sim.tick < 180 && fell === 0) {
      tell(sim, 'alerted', positionOf(sim, warrior), goblin, warrior);
      step(sim);
      if (ofKind(sim.events, 'dropped').length > 0) fell = far();
      else held += 1;
    }

    expect(held).toBeGreaterThan(3);
    expect(fell).toBeGreaterThan(2.5);
  });

  it.each([
    ['a stagger of 30 ticks', 30 / 60, 10, true],
    ['one of 29', 29 / 60, 10, false],
    ['his death', 0, 100, true],
  ])('lets it fall at %s', (_what, stagger, damage, falls) => {
    const blow = { ...CLEAVE, stagger, damage };
    // Behind him, and the blow comes long before he is alerted.
    const { sim, goblin, warrior } = bearing({
      goblinFirst,
      lights: LAMP,
      warrior: { x: -1.5, facing: 0, skills: [blow] },
    });

    const events = told(sim, 30, [{ kind: 'use', character: warrior, skill: blow.id }]);

    expect(ofKind(events, 'hit').map(({ character }) => character)).toEqual([goblin]);
    expect(ofKind(events, 'dropped').length > 0).toBe(falls);
    expect(sim.lights[0]?.carriedBy).toBe(falls ? null : goblin);
    if (falls) expect(sim.lights[0]).toMatchObject({ lit: true, lastCarrier: goblin });
  });
});

describe('a torch in the hand', () => {
  it('lets him raise no guard, and so no parry, until it is out of his hand', () => {
    const { sim, goblin } = bearing({ lights: LAMP, warrior: { x: -20 } });
    const guard: Command = { kind: 'guard', character: goblin, up: true };

    const held = told(sim, 5, [guard]);

    expect(ofKind(held, 'refused')).toMatchObject([{ skill: 'guard', reason: 'hands' }]);
    expect(refusalOf(sim, goblin, 'guard')).toBe('hands');

    told(sim, 5, [{ kind: 'drop', character: goblin }, guard]);

    expect(refusalOf(sim, goblin, 'guard')).toBeNull();
  });

  it('is passed by what snuffs, and stays lit in it', () => {
    const sim = createSim({
      seed: 1,
      world: new FakeWorld([]),
      // A lamp where the torch is, to show that the blow does fall there.
      lights: [torch(1), { source: source(), position: LIES }],
      rules: SCORCHING,
      characters: [placed({ x: 3, facing: 180, skills: [SNUFF] }), spawn(GOBLIN, 0, 0)],
    });

    const events = told(sim, 120, [
      { kind: 'aim', character: 0, x: LIES.x, z: LIES.z },
      { kind: 'use', character: 0, skill: SNUFF.id },
    ]);

    expect(ofKind(events, 'quenched')).toHaveLength(1);
    expect(sim.lights[1]?.lit).toBe(false);
    expect(sim.lights[0]).toMatchObject({ lit: true, carriedBy: 1 });
  });

  it('is no fire: held or on the floor it burns nobody, warms nothing and nobody keeps off it', () => {
    const shy: Character = { ...GOBLIN, fearsFire: { keeps: 3, near: 5, fear: 0.25 } };
    const thing = barrel(0.8, -0.2);
    const { sim, goblin } = bearing({
      goblinFirst: true,
      lights: LAMP,
      goblin: { stats: shy },
      warrior: { x: -20 },
      burnables: [thing],
    });

    const held = told(sim, 600);

    expect(burnableOf(sim, 0)).toMatchObject({ stage: 'whole', warmth: 0 });

    // Let fall, it lies where the barrel does not catch from it, but where a fire would warm it.
    Object.assign(positionOf(sim, goblin), { x: -0.5 });
    const lying = told(sim, 600, [{ kind: 'drop', character: goblin }]);

    expect(ofKind([...held, ...lying], 'afflicted')).toEqual([]);
    expect(ofKind([...held, ...lying], 'hurt')).toEqual([]);
    const { x, z } = sim.lights[0]?.position ?? expect.fail();
    const apart = Math.hypot(x - thing.position.x, z - thing.position.z);
    expect(apart).toBeGreaterThan(1);
    expect(apart).toBeLessThan(1.5);
    expect(burnableOf(sim, 0)).toMatchObject({ stage: 'whole', warmth: 0 });
    expect(viewOf(sim, goblin).seen.count).toBe(0);
    expect(positionOf(sim, goblin)).toMatchObject({ x: -0.5, z: 0 });
  });
});

describe('a bearer as others see him', () => {
  /** The Warrior at so many metres along x from a bearer at the origin. */
  const looking = (apart: number, facing: number, lights: readonly LightPlacement[] = [torch(1)]) =>
    sceneOf({
      lights,
      characters: [spawn(WARRIOR, apart, 0, facing), spawn(GOBLIN, 0, 0, 0, 'brain')],
    });

  it.each([
    [13.9, true],
    [14.1, false],
  ])('stands in full light: at %f m he is seen, %s', (apart, seen) => {
    const sim = looking(apart, 180);
    step(sim);

    expect(known(sim, 0, 1).seen).toBe(seen);
  });

  it('is not seen in the dark beyond the 6 m of it without his torch', () => {
    const sim = looking(6.5, 180, []);
    step(sim);

    expect(known(sim, 0, 1).seen).toBe(false);
  });

  it.each([
    [24, 'suspicious', 'sign'],
    [24.4, 'unaware', 'none'],
  ])('gives the sign to a foe whose back is to him at %f m: %s', (apart, stage, sense) => {
    // Facing +x, so away from him.
    const sim = looking(apart, 0);
    step(sim);

    expect(known(sim, 0, 1)).toMatchObject({ seen: false, stage, sense });
  });

  it('gives his friend no sign', () => {
    const sim = sceneOf({
      lights: [torch(2)],
      characters: [
        spawn(WARRIOR, -40, 0, 180),
        spawn(GOBLIN, 10, 0, 0, 'brain'),
        spawn(GOBLIN, 0, 0, 0, 'brain'),
      ],
    });
    step(sim);

    expect(known(sim, 1, 0)).toMatchObject({ stage: 'unaware', sense: 'none' });
    expect(describeSenses(sim, 1).lights[0]).toMatchObject({ expected: true, tick: 0 });
  });
});

describe.each([false, true])('with the bearer listed first: %s', (goblinFirst) => {
  /** The torch of the goblin, and nothing else to see by. */
  const lights = [torch(goblinFirst ? 0 : 1)];
  const at =
    (id: number, orders: Parameters<typeof givenTo>[1][]) =>
    (tick: number): Command[] =>
      tick % 6 === 1 ? givenTo(id, orders[(tick - 1) / 6] ?? []) : [];
  const selfOf = (sim: Sim, id: number): string => {
    const { characters, combat, senses, brains } = running(sim);
    return JSON.stringify([characters[id], combat[id], senses[id], brains[id]?.mind]);
  };

  it('is blind: what he neither sees nor hears changes nothing about him', async () => {
    const wall = new FakeWorld([{ centre: { x: 25, y: 1.5, z: 0 }, size: { x: 1, y: 3, z: 200 } }]);
    await scripts.assert(
      scripts.property(seeds, script(40), (seed, orders) => {
        const setting: Setting = { seed, world: wall, lights, warrior: { x: 40 }, goblinFirst };
        const acted = meeting(setting);
        const stood = meeting(setting);
        const { goblin, warrior } = acted;
        const given = at(warrior, [...orders]);
        for (let tick = 0; tick < 240; tick += 1) {
          runFor(acted.sim, 1, given);
          runFor(stood.sim, 1);
          expect(ordersOf(acted.sim)).toEqual(ordersOf(stood.sim));
          expect(selfOf(acted.sim, goblin)).toBe(selfOf(stood.sim, goblin));
        }
      }),
      { ...RUNS, numRuns: 25 },
    );
  });

  it('hears late news by his torch: nothing changes what he orders within his reaction', async () => {
    let differed = 0;
    await fc.assert(
      fc.property(seeds, fc.integer({ min: 10, max: 150 }), script(8), (seed, from, orders) => {
        const personality = personalityOf({ reaction: REACTION / 60 });
        const setting: Setting = { seed, personality, lights, warrior: { x: 7 }, goblinFirst };
        const one = meeting(setting);
        const other = meeting(setting);
        const { goblin, warrior } = one;
        const body = (sim: Sim): string =>
          JSON.stringify([positionOf(sim, goblin), running(sim).combat[goblin]]);
        const given = at(warrior, [...orders]);
        for (let tick = 1; tick <= from + 48; tick += 1) {
          // What touches its own body it knows at once.
          if (body(one.sim) !== body(other.sim)) return;
          runFor(one.sim, 1);
          runFor(other.sim, 1, (now) => (now >= from ? given(now - from + 1) : []));
          const same = JSON.stringify(ordersOf(one.sim)) === JSON.stringify(ordersOf(other.sim));
          if (tick < from + REACTION) expect(same, `tick ${String(tick)}`).toBe(true);
          if (!same) {
            differed += 1;
            return;
          }
        }
      }),
      { ...RUNS, numRuns: 60 },
    );
    // The runs do part in the end, or this would show nothing.
    expect(differed).toBeGreaterThan(10);
  });
});

describe('a torch that a bearer has let fall', () => {
  /** Alerted from the first tick, he lets it go on it, 1 m before a Warrior who has a free hand. */
  function fallen() {
    const made = bearing({ lights: LAMP, warrior: { x: 1.2 } });
    tell(made.sim, 'alerted', { x: 1.2, y: 0, z: 0 }, made.goblin, made.warrior);
    step(made.sim);
    expect(made.sim.lights[0]?.carriedBy).toBeNull();
    return made;
  }

  it('is stamped out by the player in 0.6 s, heard 4 m, and never taken up by him', () => {
    const { sim, goblin, warrior } = fallen();
    // Dead, so that no blow of his breaks the work off.
    Object.assign(running(sim).combat[goblin] ?? {}, { health: 0 });
    step(sim);

    const events = told(sim, 40, [interact(warrior)]);
    const [out] = ofKind(events, 'quenched');

    expect(ofKind(events, 'took')).toEqual([]);
    expect(out).toMatchObject({ character: warrior, noise: 4, tick: 2 + 36 + 1 });
    expect(sim.lights[0]).toMatchObject({ lit: false, carriedBy: null });

    told(sim, 5, [interact(warrior)]);

    expect(handOf(sim, warrior).work).toBe('none');
    expect(sim.lights[0]?.carriedBy).toBeNull();
  });

  it.each([
    ['his own side', GOBLIN, false],
    ['the other', WARRIOR, true],
  ] as const)('is put out by a friend beside it who holds back, if of %s: %s', (_, of, out) => {
    // One who has no will but to snuff and to give ground, beside a torch that another let fall.
    const personality = personalityOf({ weights: only('snuff', 'retreat') });
    const sim = createSim({
      seed: 1,
      world: new FakeWorld([]),
      lights: [torch(0), ...LAMP],
      rules: SCORCHING,
      characters: [
        placed({ stats: of }),
        { ...placed({ stats: GOBLIN, x: 1.2, facing: 180, control: 'brain' }), personality },
        placed({ stats: of.side === 'greenskins' ? WARRIOR : GOBLIN, x: -40 }),
      ],
    });
    step(sim, [{ kind: 'drop', character: 0 }]);
    // He goes far off, so that no foe beside the torch keeps it from its work.
    Object.assign(positionOf(sim, 0), { x: -30 });
    const foe = out ? 0 : 2;

    for (let tick = 0; tick < 300; tick += 1) {
      tell(sim, 'suspicious', { x: -30, y: 0, z: 0 }, 1, foe);
      step(sim);
    }

    expect(sim.lights[0]?.lit).toBe(!out);
    expect(sim.lights[0]?.carriedBy).toBeNull();
  });
});

/** What a torch can set alight, each so far from where that of a goblin at the origin comes down. */
const doorwayAt = (apart: number, door: RoomDoorway['door'] = 'shut'): RoomDoorway => ({
  // The middle of one leaf is beside the torch.
  centre: { x: LIES.x + apart, y: 1.35, z: LIES.z + 0.5 },
  size: { x: 0.3, y: 3, z: 2 },
  between: [0, 1],
  door,
});
const jambs = ({ centre }: RoomDoorway): Box[] => [
  block(centre.x - 0.15, centre.x + 0.15, -20, centre.z - 1),
  block(centre.x - 0.15, centre.x + 0.15, centre.z + 1, 20),
];

type Thing = 'barrel' | 'door' | 'open door' | 'oil';

function settingOf(thing: Thing, apart: number): Setting {
  if (thing === 'barrel') {
    const placement = barrel(LIES.x + apart, LIES.z);
    const boxes = [FLOOR, boxOf(placement)];
    return { burnables: [placement], boxes, world: new FakeWorld(boxes) };
  }
  if (thing === 'oil') return { burnables: [pool()], rules: OILED };
  const doorway = doorwayAt(apart, thing === 'open door' ? 'open' : 'shut');
  const boxes = [FLOOR, ...jambs(doorway)];
  return {
    burnables: [doorThing(doorway)],
    doorways: [doorway],
    boxes,
    world: new FakeWorld(boxes),
  };
}

type How = 'let fall' | 'death' | 'a stagger';

interface Drop {
  readonly thing: Thing;
  readonly apart: number;
  readonly how: How;
  readonly goblinFirst: boolean;
  /** Whether the player holds the torch in the bearer's place, with all else the same. */
  readonly byPlayer?: boolean;
}

/** Lets the torch come down and says when it did, and what has become of the thing. */
function comesDown({ thing, apart, how, goblinFirst, byPlayer = false }: Drop) {
  const blow = { ...CLEAVE, stagger: 0.5, damage: 10 };
  const base = settingOf(thing, apart);
  const hit: Placed = how === 'a stagger' ? { x: -1.5, facing: 0, skills: [blow] } : { x: 15 };
  const { sim, goblin, warrior } = bearing({
    goblinFirst,
    ...base,
    lights: LAMP,
    warrior: hit,
    goblin: byPlayer ? { control: 'player' } : {},
  });
  if (thing === 'oil') spill(running(sim), 0, { x: LIES.x + apart, y: 0, z: LIES.z });

  const commands: Command[] = [];
  if (how === 'a stagger') commands.push({ kind: 'use', character: warrior, skill: blow.id });
  if (how === 'death') Object.assign(running(sim).combat[goblin] ?? {}, { health: 0 });
  if (how === 'let fall') {
    if (byPlayer) commands.push({ kind: 'drop', character: goblin });
    else tell(sim, 'alerted', { x: 15, y: 0, z: 0 }, goblin, warrior);
  }

  let fell = 0;
  while (sim.tick < 30 && fell === 0) {
    step(sim, sim.tick === 0 ? commands : []);
    if (ofKind(sim.events, 'dropped').length > 0) fell = sim.tick;
  }
  const { stage, since } = burnableOf(sim, 0) ?? expect.fail();
  return { fell, stage, since, by: running(sim).burnables?.by[0], goblin };
}

const DROPS = (['barrel', 'door', 'oil'] as const).flatMap((thing) =>
  (['let fall', 'death', 'a stagger'] as const).map((how) => [thing, how] as const),
);

describe.each([false, true])('what his torch sets alight, listed first: %s', (goblinFirst) => {
  it.each(DROPS)('is the %s 0.5 m off, on the tick on which it is %s', (thing, how) => {
    const his = comesDown({ thing, apart: 0.5, how, goblinFirst });

    expect(his.fell).toBeGreaterThan(0);
    expect(his).toMatchObject({ stage: 'burning', since: his.fell, by: his.goblin });

    const yours = comesDown({ thing, apart: 0.5, how, goblinFirst, byPlayer: true });

    expect(yours).toEqual(his);
  });

  it.each(DROPS)('is not the %s 1.1 m off, as it is %s', (thing, how) => {
    const his = comesDown({ thing, apart: 1.1, how, goblinFirst });

    expect(his.fell).toBeGreaterThan(0);
    expect(his).toMatchObject({ stage: 'whole', by: -1 });
  });

  it('is not a door that is open', () => {
    const his = comesDown({ thing: 'open door', apart: 0.5, how: 'let fall', goblinFirst });

    expect(his.fell).toBeGreaterThan(0);
    expect(his.stage).toBe('whole');
  });
});

describe('the hand of a bearer', () => {
  /** A goblin with a lit torch who does nothing of himself, 0.8 m before something. */
  function at(control: 'brain' | 'player', setting: Setting) {
    return bearing({
      ...setting,
      lights: LAMP,
      warrior: { x: -20 },
      goblin: { control },
      personality: personalityOf({ ...GOBLINS, weights: only() }),
    });
  }
  const guarding = (goblin: number): Command[] => [
    { kind: 'guard', character: goblin, up: true },
    interact(goblin),
  ];

  it.each([
    ['brain', 'whole'],
    ['player', 'burning'],
  ] as const)('sets a barrel alight if it is that of a %s: %s', (control, stage) => {
    const { sim, goblin } = at(control, settingOf('barrel', 0.6));

    told(sim, 120, [interact(goblin)]);

    expect(burnableOf(sim, 0)?.stage).toBe(stage);
    expect(sim.lights[0]?.carriedBy).toBe(goblin);
  });

  it.each([
    ['brain', 'whole', false],
    ['player', 'burning', true],
  ] as const)('at a shut door, if it is that of a %s: %s', (control, stage, shut) => {
    const { sim, goblin } = at(control, settingOf('door', 0.6));

    // With the guard key, by which the player holds his torch to a door.
    const events = told(sim, 120, guarding(goblin));

    expect(burnableOf(sim, 0)?.stage).toBe(stage);
    expect(running(sim).doors?.shut[0] === 1).toBe(shut);
    expect(ofKind(events, 'ignited')).toHaveLength(shut ? 1 : 0);
  });

  it('burns a web across his way', () => {
    const web = doorwayAt(0.6, 'web');
    const boxes = [FLOOR, ...jambs(web)];
    const { sim, goblin } = at('brain', {
      doorways: [web],
      boxes,
      world: new FakeWorld(boxes),
    });

    const events = told(sim, 60, [interact(goblin)]);

    expect(ofKind(events, 'burned')).toMatchObject([{ character: goblin }]);
    expect(isAlight(sim, goblin)).toBe(false);
  });
});

describe.each([false, true])('the fire that his torch starts, friend first: %s', (friendFirst) => {
  /** The bearer is 2, and his friend, out of sight of the barrel behind a pillar, is 0 or 1. */
  function scene() {
    const friend = friendFirst ? 0 : 1;
    const player = friendFirst ? 1 : 0;
    const thing = barrel(LIES.x + 0.5, LIES.z);
    const pillar = block(-3, 4, 3, 3.5);
    const boxes = [FLOOR, pillar, boxOf(thing)];
    const thinker = (x: number, z: number, facing: number) => ({
      ...placed({ stats: GOBLIN, x, z, facing, control: 'brain' }),
      personality: GOBLINS,
    });
    const characters = [placed({ x: 12, facing: 0 }), thinker(0, 6, 90), thinker(0, 0, 0)];
    if (friendFirst) characters.splice(0, 2, thinker(0, 6, 90), placed({ x: 12, facing: 0 }));
    const sim = createSim({
      seed: 1,
      world: new FakeWorld(boxes),
      boxes,
      lights: [torch(2)],
      rules: SCORCHING,
      burnables: [thing],
      characters,
    });
    tell(sim, 'alerted', { x: 12, y: 0, z: 0 }, 2, player);
    step(sim);
    expect(burnableOf(sim, 0)).toMatchObject({ stage: 'burning', since: 1 });
    return { sim, friend, player };
  }

  it('is known to his friend one reaction on, who stays unaware', () => {
    const { sim, friend, player } = scene();
    const knows: number[] = [];
    while (sim.tick < 120) {
      step(sim);
      if (viewOf(sim, friend).seen.count > 0) knows.push(sim.tick);
      expect(known(sim, friend, player).stage).toBe('unaware');
    }

    expect(knows[0]).toBe(1 + REACTION);
  });

  it('is a sign to the side of the player, and none to his own', () => {
    const { sim, friend, player } = scene();
    const spare = 1;

    expect(describeSenses(sim, player).lights[spare]).toMatchObject({ tick: 1 });
    expect(describeSenses(sim, friend).lights[spare]).toMatchObject({ expected: true, tick: 0 });
    expect(known(sim, player, 2)).toMatchObject({ stage: 'suspicious', sense: 'sign' });
  });
});
