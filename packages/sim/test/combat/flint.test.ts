// The flint of whoever no brain commands (docs/design/light.md, "Lighting and putting out"): with no
// flame and nothing else to do, his free hand strikes a light on a dark torch or brazier.
import type {
  Item,
  LightSource,
  RoomDoorway,
  RoomFind,
  RoomTreasure,
  Skill,
} from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  type CharacterSpawn,
  createSim,
  handOf,
  type LightPlacement,
  type Sim,
  type SimRules,
  workOf,
} from '../../src';
import { layPool } from '../../src/burnables';
import { stagger } from '../../src/combat/actions';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { source } from '../fixtures';
import { archer, ARCHERY, arrowsIn, SHOT, taking } from '../projectiles/fixtures';
import { block, slab } from '../walks';
import {
  aim,
  CLEAVE,
  dodge,
  GOBLIN,
  guard,
  move,
  ofKind,
  placed,
  type Placed,
  RULES,
  run,
  STAB,
  use,
  WARRIOR,
} from './fixtures';
import { AHEAD, scene as burning, interact } from './fire';
import { oiled, pool } from './oil';

/** The ticks of striking, by `RULES`: 3 s. */
const STRIKE = 180;
/** And how far it is heard. */
const HEARD = 6;

const BRAZIER: LightSource = source({
  id: 'brazier',
  putOut: { seconds: 2, noise: 8 },
  kindle: { seconds: 1.5, noise: 4 },
});
const PYRE: LightSource = source({ id: 'pyre', putOut: null, kindle: null });

const FLOOR = slab(-10, 10, -10, 10, 0);
const POTION: Item = {
  id: 'healing-potion',
  name: 'Healing potion',
  piece: 'flask',
  slot: 'potion',
  most: 2,
  drink: { seconds: 1, heals: 40, gives: null },
  wield: null,
  throw: null,
};
const WITH_ITEMS: SimRules = { ...RULES, items: { [POTION.id]: POTION } };
/** A metre ahead of a Warrior at the origin, who faces +x: dark, unless said otherwise. */
const brazier = (x = 1, z = 0, lit = false, of = BRAZIER): LightPlacement => ({
  source: of,
  position: { x, y: 1.5, z },
  lit,
});
const torch = (lit = false, carriedBy = 0): LightPlacement => ({
  source: source(),
  position: { x: 0, y: 1.5, z: 0 },
  lit,
  carriedBy,
});
/** One far off, who is in nobody's way. */
const FAR: Placed = { stats: GOBLIN, x: 8, z: 8, facing: 180 };

interface Options {
  readonly rules?: SimRules;
  readonly boxes?: readonly Box[];
  readonly doorways?: readonly RoomDoorway[];
  readonly treasures?: readonly RoomTreasure[];
  readonly finds?: readonly RoomFind[];
}

function scene(
  characters: readonly Placed[],
  lights: readonly LightPlacement[],
  { rules = RULES, boxes = [FLOOR], doorways, treasures, finds }: Options = {},
): Sim {
  return createSim({
    seed: 1,
    world: new FakeWorld(boxes),
    lights,
    rules,
    characters: characters.map((one): CharacterSpawn => placed(one)),
    ...(doorways && { doorways }),
    ...(treasures && { treasures }),
    ...(finds && { finds }),
  });
}

const running = (sim: Sim): RunningSim => sim as RunningSim;
const who = (sim: Sim, id = 0) => running(sim).characters[id] ?? expect.fail();
const light = (sim: Sim, place = 0) => running(sim).lights[place] ?? expect.fail();
const kindled = (events: ReturnType<typeof run>) => ofKind(events, 'kindled');
const sparked = (events: ReturnType<typeof run>) => ofKind(events, 'sparked');
const refused = (events: ReturnType<typeof run>) =>
  ofKind(events, 'refused').map(({ skill, reason }) => [skill, reason]);

describe('a dark light that stays where it is', () => {
  it('is lit by the flint in 3 s, and gives no light until it catches', () => {
    const sim = scene([{}, FAR], [brazier()]);
    expect(handOf(sim, 0)).toEqual({ work: 'flint', thing: 0 });

    const before = run(sim, STRIKE, interact(0));

    expect(workOf(sim, 0)).toBe('flint');
    expect(light(sim)).toMatchObject({ lit: false, brightness: 0 });
    expect(kindled(before)).toEqual([]);

    const events = run(sim, 1);

    expect(kindled(events)).toMatchObject([{ character: 0, light: 0, noise: HEARD }]);
    expect(light(sim)).toMatchObject({ lit: true, litBy: 0 });
    expect(workOf(sim, 0)).toBe('none');
  });

  it('is heard 6 m on every tick of the work', () => {
    const sim = scene([{}, FAR], [brazier()]);
    const noises = new Set<number>();

    run(sim, 1, interact(0));
    for (let tick = 1; tick < STRIKE; tick += 1) {
      run(sim, 1);
      noises.add(who(sim).noise);
    }

    expect([...noises]).toEqual([HEARD]);
    run(sim, 2);
    expect(who(sim).noise).toBe(0);
  });

  it('throws sparks once a second, half a second in', () => {
    const sim = scene([{}, FAR], [brazier()]);

    const events = run(sim, STRIKE + 60, interact(0));

    expect(sparked(events).map(({ tick }) => tick)).toEqual([31, 91, 151]);
    expect(sparked(events)[0]).toMatchObject({ character: 0, light: 0, at: { x: 0, y: 0, z: 0 } });
  });

  it('is the nearest to the aim, of several', () => {
    const sim = scene([{}, FAR], [brazier(1, 0.4), brazier(1, -0.4)]);

    run(sim, 1, aim(0, 1, -0.5));

    expect(handOf(sim, 0)).toEqual({ work: 'flint', thing: 1 });
  });

  it.each([0, 45, 90, 135, 180, 225, 270, 315])(
    'is found from %i degrees round it, by one who faces it',
    (degrees) => {
      const way = (degrees * Math.PI) / 180;
      const from = { x: 1 + Math.cos(way), z: Math.sin(way), facing: (degrees + 180) % 360 };
      const sim = scene([from, FAR], [brazier()]);

      run(sim, 1, aim(0, 1, 0));

      expect(handOf(sim, 0)).toEqual({ work: 'flint', thing: 0 });
    },
  );

  it.each([
    ['one that states no kindle', brazier(1, 0, false, PYRE)],
    ['one that burns', brazier(1, 0, true)],
    ['one out of reach', brazier(2)],
  ])('is none for the flint: %s', (_, placement) => {
    const sim = scene([{}, FAR], [placement]);

    expect(handOf(sim, 0).work).not.toBe('flint');
  });

  it('is not offered behind a wall', () => {
    const sim = scene([{}, FAR], [brazier()], { boxes: [FLOOR, block(0.55, 0.75, -1, 1)] });

    expect(handOf(sim, 0).work).toBe('none');
  });
});

describe('the dark torch in his own hand', () => {
  it('is lit by the flint', () => {
    const sim = scene([{}, FAR], [torch()]);
    expect(handOf(sim, 0)).toEqual({ work: 'flintTorch', thing: 0 });

    const events = run(sim, STRIKE + 1, interact(0));

    expect(kindled(events)).toMatchObject([
      { character: 0, light: 0, noise: HEARD, tick: STRIKE + 1 },
    ]);
    expect(light(sim)).toMatchObject({ lit: true, carriedBy: 0, litBy: 0 });
  });

  it('waits for a dark brazier in reach, and is lit at it in the torch’s own time', () => {
    const sim = scene([{}, FAR], [torch(), brazier()]);
    expect(handOf(sim, 0)).toEqual({ work: 'flint', thing: 1 });
    run(sim, STRIKE + 1, interact(0));
    expect(handOf(sim, 0)).toEqual({ work: 'relight', thing: 1 });

    const events = run(sim, 61, interact(0));

    expect(kindled(events)).toMatchObject([{ light: 0, noise: 4, tick: STRIKE + 1 + 61 }]);
    expect(light(sim)).toMatchObject({ lit: true });
  });

  it('leaves a lit torch to light a brazier as it did, in the brazier’s time', () => {
    const sim = scene([{}, FAR], [torch(true), brazier()]);
    expect(handOf(sim, 0)).toEqual({ work: 'kindle', thing: 1 });

    const events = run(sim, 91, interact(0));

    expect(kindled(events)).toMatchObject([{ light: 1, noise: 4, tick: 91 }]);
    expect(sparked(events)).toEqual([]);
  });

  it('is not offered with a lit one and nothing to light', () => {
    const sim = scene([{}, FAR], [torch(true)]);

    expect(handOf(sim, 0).work).toBe('none');
  });

  it('is not struck at where it lies on the floor: it is picked up', () => {
    const sim = scene([{}, FAR], [torch()]);

    run(sim, 1, { kind: 'drop', character: 0 });
    run(sim, 1, aim(0, 0.3, -0.3));

    expect(handOf(sim, 0)).toEqual({ work: 'torch', thing: 0 });
  });
});

// Every other work in reach goes before the flint, also one further from the aim than the dark torch.
describe('where the hand finds something else', () => {
  /** A dark sconce, and the aim on it. */
  const DARK = brazier(0.7, 0.7);
  const onIt = aim(0, 0.7, 0.7);

  it('the flint is found where there is the sconce alone', () => {
    const sim = scene([{}, FAR], [DARK]);
    run(sim, 1, onIt);

    expect(handOf(sim, 0).work).toBe('flint');
  });

  it('a door goes before it', () => {
    const doorway: RoomDoorway = {
      centre: { x: 1.2, y: 1.5, z: 0 },
      size: { x: 0.3, y: 3, z: 2 },
      between: [0, 1],
      door: 'shut',
    };
    const sim = scene([{}, FAR], [DARK], { doorways: [doorway] });
    run(sim, 1, onIt);

    expect(handOf(sim, 0)).toEqual({ work: 'open', thing: 0 });
  });

  it('a treasure goes before it', () => {
    const treasure = { position: { x: 1, y: 0, z: -0.5 }, worth: 10 };
    const sim = scene([{}, FAR], [DARK], { treasures: [treasure] });
    run(sim, 1, onIt);

    expect(handOf(sim, 0)).toEqual({ work: 'treasure', thing: 0 });
  });

  it('a find goes before it', () => {
    const find = { item: POTION.id, position: { x: 1, y: 0, z: -0.5 }, heldBy: null };
    const sim = scene([{}, FAR], [DARK], { finds: [find], rules: WITH_ITEMS });
    run(sim, 1, onIt);

    expect(handOf(sim, 0)).toEqual({ work: 'find', thing: 0 });
  });

  it('an arrow goes before it', () => {
    const sim = scene([taking(WARRIOR, [CLEAVE]), archer(8, 8)], [DARK], { rules: ARCHERY });
    const arrow = arrowsIn(sim)[0] ?? expect.fail();
    Object.assign(arrow, { state: 'lying' });
    Object.assign(arrow.position, { x: 1, y: 0.02, z: -0.5 });
    run(sim, 1, onIt);

    expect(handOf(sim, 0).work).toBe('arrow');
  });

  // The sconce is an eighth of a turn from the other thing and he aims at the sconce itself, so it is
  // always the nearer to the aim.
  it.each([0, 90, 180, 270])('all go before it, from %i degrees', (degrees) => {
    const at = (turn: number, far: number) => {
      const angle = ((degrees + turn) * Math.PI) / 180;
      return { x: far * Math.cos(angle), z: far * Math.sin(angle) };
    };
    const sconce = at(45, 0.9);
    const thing = at(0, 1);
    const across = degrees % 180 === 0;
    const doorway: RoomDoorway = {
      centre: { ...at(0, 1.2), y: 1.5 },
      size: { x: across ? 0.3 : 2, y: 3, z: across ? 2 : 0.3 },
      between: [0, 1],
      door: 'shut',
    };
    const others: readonly (readonly [string, Options])[] = [
      ['open', { doorways: [doorway] }],
      ['treasure', { treasures: [{ position: { ...thing, y: 0 }, worth: 10 }] }],
      [
        'find',
        {
          finds: [{ item: POTION.id, position: { ...thing, y: 0 }, heldBy: null }],
          rules: WITH_ITEMS,
        },
      ],
    ];
    for (const [work, options] of others) {
      const sim = scene([{}, FAR], [brazier(sconce.x, sconce.z)], options);
      // Time to turn there.
      run(sim, 30, aim(0, sconce.x, sconce.z));

      expect(handOf(sim, 0).work).toBe(work);
    }
    const shot = scene([taking(WARRIOR, [CLEAVE]), archer(8, 8)], [brazier(sconce.x, sconce.z)], {
      rules: ARCHERY,
    });
    const arrow = arrowsIn(shot)[0] ?? expect.fail();
    Object.assign(arrow, { state: 'lying' });
    Object.assign(arrow.position, { ...thing, y: 0.02 });
    run(shot, 30, aim(0, sconce.x, sconce.z));

    expect(handOf(shot, 0).work).toBe('arrow');
  });
});

describe('a wish to walk', () => {
  it('has nothing offered, and the press refused', () => {
    const sim = scene([{}, FAR], [brazier()]);
    run(sim, 1, move(0, 0, 1));
    expect(handOf(sim, 0).work).toBe('none');

    const events = run(sim, 1, interact(0));

    expect(refused(events)).toEqual([['interact', 'nothing']]);
    expect(workOf(sim, 0)).toBe('none');
  });
});

describe('what breaks the striking off', () => {
  /** One whom no blow staggers. */
  const ROOTED: Placed = { stats: { ...WARRIOR, poise: { factor: 1, least: 10 } } };
  const BESIDE: Placed = { stats: GOBLIN, x: 1.2, z: 0.6, facing: 210 };
  /** A works on for `STRIKE` ticks and more, and neither kindles. */
  const comesToNothing = (sim: Sim, events: ReturnType<typeof run>) => {
    events.push(...run(sim, STRIKE + 30));
    expect(kindled(events)).toEqual([]);
    expect(workOf(sim, 0)).toBe('none');
  };

  it.each([
    ['a wish to walk', move(0, 1, 0)],
    ['a new press of the guard', guard(0)],
    ['a dodge', dodge(0)],
  ])('is %s', (_, command) => {
    const sim = scene([{}, FAR], [brazier()]);
    run(sim, 10, interact(0));

    comesToNothing(sim, run(sim, 1, command));
  });

  it('is a stagger', () => {
    const sim = scene([{}, FAR], [brazier()]);
    run(sim, 10, interact(0));

    stagger(running(sim), who(sim), running(sim).rules ?? expect.fail(), 6, 1);

    comesToNothing(sim, []);
  });

  it.each([
    ['brazier', [brazier()]],
    ['torch', [torch()]],
  ])('is a blow that gets through, also to one who holds his ground: at the %s', (_, lights) => {
    const sim = scene([ROOTED, BESIDE], lights);
    run(sim, 1, interact(0));

    const events = run(sim, 1, use(1, STAB));
    events.push(...run(sim, 60));

    expect(ofKind(events, 'hit')).toHaveLength(1);
    expect(ofKind(events, 'staggered')).toEqual([]);
    comesToNothing(sim, events);
  });

  it('is an arrow that gets through', () => {
    const shooter = archer(8);
    const sim = scene([ROOTED, shooter], [brazier()], { rules: ARCHERY });
    run(sim, 1);

    const events = run(sim, 1, aim(1, 0, 0), use(1, SHOT), interact(0));
    events.push(...run(sim, 90));

    expect(ofKind(events, 'hit')).toHaveLength(1);
    comesToNothing(sim, events);
  });

  it('is letting fall the torch that he strikes at', () => {
    const sim = scene([{}, FAR], [torch()]);
    run(sim, 10, interact(0));

    comesToNothing(sim, run(sim, 1, { kind: 'drop', character: 0 }));
  });

  it('is not letting fall a torch while he strikes at a brazier', () => {
    const sim = scene([{}, FAR], [torch(), brazier()]);
    run(sim, 10, interact(0));

    const events = run(sim, 1, { kind: 'drop', character: 0 });
    events.push(...run(sim, STRIKE));

    expect(kindled(events)).toMatchObject([{ light: 1 }]);
  });
});

describe('what the flint does not light', () => {
  it('is a barrel: his own dark torch is struck, and then sets it alight', () => {
    const sim = burning([{}, FAR], { torches: ['unlit'], burnables: [AHEAD] });
    expect(handOf(sim, 0)).toEqual({ work: 'flintTorch', thing: 0 });

    run(sim, STRIKE + 1, interact(0));

    expect(handOf(sim, 0)).toEqual({ work: 'ignite', thing: 0 });
  });

  it('is a barrel, to one with no torch', () => {
    const sim = burning([{}, FAR], { torches: [], burnables: [AHEAD] });

    const events = run(sim, 1, interact(0));

    expect(refused(events)).toEqual([['interact', 'nothing']]);
  });

  it('is a shut door with the guard held: it opens', () => {
    const doorway: RoomDoorway = {
      centre: { x: 1.2, y: 1.5, z: 0 },
      size: { x: 0.3, y: 3, z: 2 },
      between: [0, 1],
      door: 'shut',
    };
    const sim = scene([{}, FAR], [], { doorways: [doorway] });
    run(sim, 30, guard(0));

    expect(handOf(sim, 0).work).toBe('open');
  });

  it('is a pool of oil', () => {
    for (const torch of ['unlit', null] as const) {
      const sim = oiled([{}, FAR], { torches: [torch], burnables: [pool()] });
      const burnables = running(sim).burnables ?? expect.fail();
      layPool(burnables, 0, { x: 1, y: 0, z: 0 });

      expect(handOf(sim, 0).work).toBe(torch ? 'flintTorch' : 'none');
    }
  });

  it('is a web across a way: the hand cuts it', () => {
    const web: RoomDoorway = {
      centre: { x: 1.2, y: 1.5, z: 0 },
      size: { x: 0.3, y: 3, z: 2 },
      between: [0, 1],
      door: 'web',
    };
    const sim = scene([{}, FAR], [], { doorways: [web] });

    expect(handOf(sim, 0).work).toBe('open');
  });

  it('is an arrow in a quiver', () => {
    const sim = scene([taking(WARRIOR, [CLEAVE]), FAR], [], { rules: ARCHERY });

    expect(handOf(sim, 0).work).toBe('none');
  });

  it('and no brain strikes one', () => {
    const sim = scene([{ control: 'brain' }, FAR], [brazier()]);
    expect(handOf(sim, 0).work).toBe('none');

    const dark = scene([{ control: 'brain' }, FAR], [torch()]);
    expect(handOf(dark, 0).work).toBe('none');
  });
});

describe('a web over a dark light', () => {
  const webbed = () =>
    createSim({
      seed: 1,
      world: new FakeWorld([FLOOR]),
      lights: [brazier()],
      rules: RULES,
      characters: [placed({}), placed(FAR)],
      webs: [{ over: 'light', thing: 0 }],
    });
  /** The ticks of cutting, by `RULES`: those of a door. */
  const CUT = 30;

  it('is cut first, and nothing begins on the tick it goes', () => {
    const sim = webbed();
    expect(handOf(sim, 0).work).toBe('strip');
    run(sim, CUT, interact(0));

    const events = run(sim, 1, interact(0));

    expect(ofKind(events, 'bared')).toHaveLength(1);
    expect(workOf(sim, 0)).toBe('none');
    expect(refused(events)).toEqual([]);
    run(sim, 1);
    expect(handOf(sim, 0).work).toBe('flint');
  });
});

describe('a door that another opens as the press comes', () => {
  const doorway: RoomDoorway = {
    centre: { x: 0, y: 1.5, z: 0 },
    size: { x: 0.3, y: 3, z: 2 },
    between: [0, 1],
    door: 'shut',
  };

  it('spends the press, and strikes no light beside it', () => {
    // The brazier is behind him, so he turns to it only by the aim.
    const sim = scene([{ x: -1 }, { x: 1, facing: 180 }], [brazier(-1, 0.8)], {
      doorways: [doorway],
    });
    // The other opens it: 30 ticks.
    run(sim, 30, interact(1));

    const events = run(sim, 1, interact(0));

    expect(ofKind(events, 'opened')).toHaveLength(1);
    expect(workOf(sim, 0)).toBe('none');
    expect(refused(events)).toEqual([]);
  });
});

describe('two at one dark brazier', () => {
  it.each([true, false])('is lit by the nearer (the nearer listed first: %s)', (first) => {
    const near: Placed = { x: 0.2 };
    const far: Placed = { x: 2.3, facing: 180 };
    const sim = scene(first ? [near, far] : [far, near], [brazier()]);
    const nearer = first ? 0 : 1;

    const events = run(sim, STRIKE + 30, interact(0), interact(1));

    expect(kindled(events)).toMatchObject([{ character: nearer, tick: STRIKE + 1 }]);
    expect(workOf(sim, 1 - nearer)).toBe('none');
  });
});

describe('a light that another lit meanwhile', () => {
  it('stays as it is, and nothing more is told', () => {
    const skills: readonly Skill[] = [CLEAVE];
    const sim = scene([{ skills }, FAR], [brazier()]);
    run(sim, 10, interact(0));
    Object.assign(light(sim), { lit: true });

    const events = run(sim, STRIKE);

    expect(kindled(events)).toEqual([]);
  });

  it.each([true, false])(
    'ends the striking on the tick on which it is lit (the striker listed first: %s)',
    (first) => {
      const striker: Placed = {};
      const lighter: Placed = { x: 2, facing: 180 };
      const [his, other] = first ? [0, 1] : [1, 0];
      const sim = scene(first ? [striker, lighter] : [lighter, striker], [
        torch(true, other),
        brazier(),
      ]);
      run(sim, 1, interact(his));
      // With his torch the other takes the 1.5 s of the brazier: 90 ticks.
      run(sim, 1, interact(other));
      run(sim, 89);
      expect(workOf(sim, his)).toBe('flint');

      const events = run(sim, 1);

      expect(kindled(events)).toMatchObject([{ character: other, light: 1 }]);
      expect(events.filter((event) => 'character' in event && event.character === his)).toEqual([]);
      expect(workOf(sim, his)).toBe('none');
      expect(who(sim, his).noise).toBe(0);
      expect(sparked(run(sim, STRIKE))).toEqual([]);
    },
  );
});

// He wishes for nothing meanwhile, so the striking runs to its end and asks there once more.
describe('a striking that is done and lights nothing', () => {
  /** Strikes until the tick before the last, changes something, and gives what the last tick told. */
  function strikesAndThen(sim: Sim, change: () => void) {
    run(sim, 10, interact(0));
    change();
    run(sim, STRIKE - 10);
    expect(workOf(sim, 0)).not.toBe('none');
    const events = run(sim, 1);
    expect(workOf(sim, 0)).toBe('none');
    return events;
  }

  it('is at a light that is out of reach by then', () => {
    const sim = scene([{}, FAR], [brazier()]);

    const events = strikesAndThen(sim, () => Object.assign(who(sim).position, { x: -1 }));

    expect(kindled(events)).toEqual([]);
    expect(light(sim).lit).toBe(false);
  });

  it('is at a light that stone hides by then', () => {
    const sim = scene([{}, FAR], [brazier()], { boxes: [FLOOR, block(0.55, 0.75, 0.2, 2)] });

    const events = strikesAndThen(sim, () => Object.assign(who(sim).position, { z: 1 }));

    expect(kindled(events)).toEqual([]);
    expect(light(sim).lit).toBe(false);
  });

  it('is at a torch that is no longer his', () => {
    const sim = scene([{}, FAR], [torch()]);

    const events = strikesAndThen(sim, () =>
      Object.assign(light(sim), { carriedBy: null, lastCarrier: 0 }),
    );

    expect(kindled(events)).toEqual([]);
    expect(light(sim).lit).toBe(false);
  });
});

describe('a find that he has no room for', () => {
  const FIND = { item: POTION.id, position: { x: 1, y: 0, z: -0.5 }, heldBy: null };
  const FULL: Placed = { carries: [POTION.id, POTION.id] };

  it.each([
    ['a dark sconce', [brazier(0.7, 0.7)]],
    ['his dark torch', [torch()]],
  ])('refuses the press as full beside %s, and strikes nothing', (_, lights) => {
    const sim = scene([FULL, FAR], lights, { finds: [FIND], rules: WITH_ITEMS });
    expect(handOf(sim, 0).work).toBe('none');

    const events = run(sim, 1, interact(0));

    expect(refused(events)).toEqual([['interact', 'full']]);
    expect(workOf(sim, 0)).toBe('none');
  });
});
