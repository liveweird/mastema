// The elixirs: items that give an effect, one of which is carried (docs/design/combat.md#elixirs).
import type { Drink, Effect, Item, RoomFind } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  carriedIn,
  carriedOf,
  type CharacterSpawn,
  type Command,
  createRecorder,
  createSim,
  describeCombat,
  drinkOf,
  effectsOf,
  findOf,
  handOf,
  hashSim,
  refusalOf,
  replay,
  type Setup,
  type Sim,
  type SimEvent,
  type SimRules,
} from '../../src';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { hashByBytes } from '../reference/hash-by-bytes';
import { slab } from '../walks';
import {
  aim,
  dodge,
  GOBLIN,
  guard,
  LUNGE,
  move,
  placed,
  type Placed,
  RULES,
  run,
  STAB,
  use,
} from './fixtures';

/** The ticks of drinking, and of the 30 s that an elixir works. */
const WORK = 60;
const LASTS = 1800;
/** The ticks of taking a find. */
const TAKES = 36;

const UNCHANGED: Effect['multiplies'] = {
  speed: 1,
  dodgeDistance: 1,
  windup: 1,
  sightCone: 1,
  sightRange: 1,
  stagger: 1,
};

const effect = (id: string, multiplies: Partial<Effect['multiplies']>): Effect => ({
  id,
  name: id,
  multiplies: { ...UNCHANGED, ...multiplies },
  harm: null,
  lasts: 30,
  stacks: 1,
  wound: false,
  bandage: false,
  rolledOut: false,
  canDodge: true,
});

const elixir = (of: string): Item & { drink: Drink } => ({
  id: `elixir-of-${of}`,
  name: `Elixir of ${of}`,
  piece: `phial-${of}`,
  slot: 'elixir',
  most: 1,
  drink: { seconds: 1, heals: null, gives: of },
  wield: null,
  throw: null,
});

const SWIFT = elixir('swiftness');
const OWL = elixir('owls-eyes');
const STONE = elixir('stoneskin');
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

const EFFECTS = [
  effect('swiftness', { speed: 1.25, dodgeDistance: 1.3 }),
  effect('owls-eyes', { sightRange: 1.5, sightCone: 1.25 }),
  effect('stoneskin', { stagger: 0 }),
];

const WITH_ITEMS: SimRules = {
  ...RULES,
  effects: Object.fromEntries(EFFECTS.map((each) => [each.id, each])),
  items: Object.fromEntries([OWL, STONE, SWIFT, POTION].map((item) => [item.id, item])),
};

const FLOOR = slab(-30, 30, -30, 30, 0);
/** A goblin within the reach of its Stab of the Warrior, ahead of him and facing him. */
const BESIDE: Placed = { stats: GOBLIN, x: 1.2, z: 0, facing: 180 };
const FAR: Placed = { stats: GOBLIN, x: 20, z: 20, facing: 180 };

type Drinker = Placed & { readonly carries?: readonly string[] };

const spawnOf = ({ carries, ...rest }: Drinker): CharacterSpawn => ({
  ...placed(rest),
  ...(carries && { carries }),
});

const lying = ({ id }: Item, x: number, z = 0): RoomFind => ({
  item: id,
  position: { x, y: 0, z },
  heldBy: null,
});

function setup(characters: readonly Drinker[], finds?: readonly RoomFind[]): Setup {
  return {
    seed: 1,
    boxes: [FLOOR],
    lights: [],
    rules: WITH_ITEMS,
    characters: characters.map(spawnOf),
    ...(finds && { finds }),
  };
}

function scene(characters: readonly Drinker[], finds?: readonly RoomFind[]): Sim {
  const made = setup(characters, finds);
  return createSim({ ...made, world: new FakeWorld(made.boxes) });
}

const drink = ({ id }: Item, character = 0): Command => ({ kind: 'use', character, skill: id });
const interact = (character = 0): Command => ({ kind: 'interact', character });

type Told = readonly (SimEvent & { tick: number })[];
const of = (events: Told, kind: SimEvent['kind']): Told =>
  events.filter((event) => event.kind === kind);
const refusals = (events: Told) =>
  events.flatMap((event) => (event.kind === 'refused' ? [[event.skill, event.reason]] : []));
const statsOf = (sim: Sim, id = 0) => structuredClone(sim.characters[id]?.stats);
const lies = (sim: Sim, id = 0) => effectsOf(sim, id).map(({ effect: on, left }) => [on, left]);

describe.each([SWIFT, OWL, STONE])('the $name', (item) => {
  const { gives } = item.drink;

  it('gives its effect as it is drunk, by himself, for 30 s, and is spent', () => {
    const sim = scene([{ carries: [item.id] }, FAR]);

    const began = run(sim, 1, drink(item));
    expect(drinkOf(sim, 0)).toBe(item.id);
    const waited = run(sim, WORK - 1);
    expect(of([...began, ...waited], 'drank')).toEqual([]);
    expect([lies(sim), carriedOf(sim, 0, item.id)]).toEqual([[], 1]);

    const events = run(sim, 1);

    expect(of(events, 'drank')).toMatchObject([{ character: 0, item: item.id, health: 0 }]);
    expect(of(events, 'afflicted')).toMatchObject([{ character: 0, by: 0, effect: gives }]);
    expect([carriedOf(sim, 0, item.id), carriedIn(sim, 0, 'elixir')]).toEqual([0, null]);
    expect(describeCombat(sim, 0).action).toBe('free');
    expect(drinkOf(sim, 0)).toBeNull();
  });

  it('leaves his numbers, when it ends, what they were', () => {
    const sim = scene([{ carries: [item.id] }, FAR]);
    const before = statsOf(sim);
    run(sim, WORK + 1, drink(item));
    expect(statsOf(sim)).not.toEqual(before);

    const almost = run(sim, LASTS - 1);
    expect(of(almost, 'relieved')).toEqual([]);
    const events = run(sim, 1);

    expect(of(events, 'relieved')).toMatchObject([{ effect: gives, tick: WORK + 1 + LASTS }]);
    expect([lies(sim), statsOf(sim)]).toEqual([[], before]);
  });

  it.each([
    ['a new wish to walk', [{ carries: [item.id] }, FAR], move(0, -1, 0)],
    ['a new wish to guard', [{ carries: [item.id] }, FAR], guard(0)],
    ['a dodge', [{ carries: [item.id] }, FAR], dodge(0)],
    ['a blow that staggers', [{ carries: [item.id] }, BESIDE], use(1, STAB)],
  ] as const)('is kept and gives nothing when %s breaks it off', (_what, characters, command) => {
    const sim = scene(characters);
    run(sim, 1, drink(item));

    const events = run(sim, WORK + 30, command);

    expect(of(events, 'drank')).toEqual([]);
    expect([lies(sim), carriedOf(sim, 0, item.id)]).toEqual([[], 1]);
  });

  it('is refused when he has none, at full health too', () => {
    const sim = scene([{}, { ...FAR, carries: [item.id] }]);

    expect(refusalOf(sim, 0, item.id)).toBe('supplies');
    expect(refusals(run(sim, 1, drink(item)))).toEqual([[item.id, 'supplies']]);
  });

  it('is refused for no other reason than that', () => {
    const sim = scene([{ carries: [item.id] }, FAR]);

    expect(refusalOf(sim, 0, item.id)).toBeNull();
  });

  it('drunk again while it works begins its time anew', () => {
    const sim = scene([{ carries: [item.id] }, FAR], [lying(item, 1)]);
    run(sim, WORK + 1, drink(item));
    run(sim, TAKES + 1, interact());
    const stats = statsOf(sim);
    expect(lies(sim)).toEqual([[gives, LASTS - TAKES - 1]]);

    run(sim, WORK + 1, drink(item));

    expect(lies(sim)).toEqual([[gives, LASTS]]);
    expect(statsOf(sim)).toEqual(stats);
  });
});

describe('what each elixir does', () => {
  const drunk = (item: Item, more: Placed = {}, other: Placed = FAR): Sim => {
    const sim = scene([{ carries: [item.id], ...more }, other]);
    run(sim, WORK + 1, drink(item));
    return sim;
  };

  it('Swiftness makes him faster at every pace and dodge further', () => {
    const before = statsOf(scene([{}, FAR]));
    const sim = drunk(SWIFT);
    const after = statsOf(sim);

    expect(after?.speed).toEqual({
      sneak: (before?.speed.sneak ?? 0) * 1.25,
      walk: (before?.speed.walk ?? 0) * 1.25,
      run: (before?.speed.run ?? 0) * 1.25,
    });
    expect(after?.dodge.distance).toBe((before?.dodge.distance ?? 0) * 1.3);
  });

  it('and he goes so much further in the same time', () => {
    const [plain, swift] = [scene([{}, FAR]), drunk(SWIFT)];
    for (const sim of [plain, swift]) run(sim, 60, move(0, -1, 0));
    const gone = (sim: Sim): number => sim.characters[0]?.position.x ?? 0;

    expect(gone(swift) / gone(plain)).toBeCloseTo(1.25, 6);
  });

  it('Owl’s eyes make him see further, lit, in the dark and about him, and wider', () => {
    const before = statsOf(scene([{}, FAR]))?.sight;
    const after = statsOf(drunk(OWL))?.sight;

    expect(after).toMatchObject({
      cone: (before?.cone ?? 0) * 1.25,
      lit: (before?.lit ?? 0) * 1.5,
      dark: (before?.dark ?? 0) * 1.5,
      around: (before?.around ?? 0) * 1.5,
    });
  });

  it('Stoneskin lets no blow stagger him, so none breaks off what he drinks, and he may dodge', () => {
    const sim = scene([{ carries: [STONE.id, POTION.id] }, BESIDE]);
    run(sim, WORK + 1, drink(STONE));
    const fighter = (sim as RunningSim).combat[0];
    if (fighter) fighter.health = 50;

    run(sim, 1, drink(POTION));
    const events = run(sim, WORK, use(1, LUNGE));

    expect(of(events, 'hit')).toHaveLength(1);
    expect(of(events, 'staggered')).toEqual([]);
    expect(of(events, 'drank')).toHaveLength(1);

    const from = sim.characters[0]?.position.x;
    run(sim, 30, dodge(0));
    expect(sim.characters[0]?.position.x).not.toBe(from);
  });
});

describe('one elixir at a time', () => {
  it('leaves a second of any kind where it lies, and says that he is full', () => {
    const sim = scene([{ carries: [SWIFT.id] }, FAR], [lying(OWL, 1)]);

    expect(handOf(sim, 0).work).toBe('none');
    const events = run(sim, TAKES + 2, interact());

    expect(refusals(events)).toEqual([['interact', 'full']]);
    expect(findOf(sim, 0)).toBe(-1);
    expect(carriedIn(sim, 0, 'elixir')).toBe(SWIFT.id);
  });

  it('gives him the one that lies there once he has drunk the first', () => {
    const sim = scene([{ carries: [SWIFT.id] }, FAR], [lying(SWIFT, 1), lying(OWL, 1, 0.5)]);
    run(sim, WORK + 1, drink(SWIFT));
    run(sim, 1, aim(0, 1, 0.5));

    run(sim, TAKES + 1, interact());

    expect([carriedIn(sim, 0, 'elixir'), findOf(sim, 1)]).toEqual([OWL.id, 0]);
  });

  it('leaves room for a potion beside it, each in the order in which he got it', () => {
    const sim = scene([{ carries: [SWIFT.id] }, FAR], [lying(POTION, 1)]);

    run(sim, TAKES + 1, interact());

    expect((sim as RunningSim).finds?.carried[0]).toEqual([SWIFT.id, POTION.id]);
    expect([carriedIn(sim, 0, 'potion'), carriedIn(sim, 0, 'elixir')]).toEqual([
      POTION.id,
      SWIFT.id,
    ]);
  });

  it('says that he is full only for a find that his hand could reach', () => {
    const sim = scene([{ carries: [SWIFT.id] }, FAR], [lying(OWL, 3)]);

    expect(refusals(run(sim, 2, interact()))).toEqual([['interact', 'nothing']]);
  });

  it('stops a run in which one would carry two, or one that the rules do not know', () => {
    expect(() => scene([{ carries: [SWIFT.id, OWL.id] }, FAR])).toThrow(/so many/);
    expect(() => scene([{ carries: ['elixir-of-nothing'] }, FAR])).toThrow(/elixir-of-nothing/);
  });
});

describe('the order of the list', () => {
  const NEAR: Placed = { x: 0.5 };
  const FARTHER: Placed = { x: 1, z: 1.2, facing: 270 };

  it.each([
    ['first', [NEAR, FARTHER], 0],
    ['last', [FARTHER, NEAR], 1],
  ] as const)('decides nothing between two hands at one elixir, listed %s', (_, cast, nearer) => {
    const sim = scene([...cast, FAR], [lying(OWL, 1)]);

    run(sim, TAKES + 1, interact(0), interact(1));

    expect([carriedIn(sim, nearer, 'elixir'), carriedIn(sim, 1 - nearer, 'elixir')]).toEqual([
      OWL.id,
      null,
    ]);
  });

  it.each([true, false])('gives each what he drinks on one tick (listed first: %s)', (first) => {
    const cast: Drinker[] = [{ carries: [SWIFT.id] }, { x: 3, carries: [STONE.id] }];
    const sim = scene([...(first ? cast : cast.toReversed()), FAR]);
    const [swift, stone] = first ? [0, 1] : [1, 0];

    run(sim, WORK + 1, drink(SWIFT, swift), drink(STONE, stone));

    expect([lies(sim, swift), lies(sim, stone)]).toEqual([
      [['swiftness', LASTS]],
      [['stoneskin', LASTS]],
    ]);
  });
});

describe('the hash of a run with an elixir', () => {
  it('is that of the reference, and says what is carried', () => {
    const [swift, owl] = [
      scene([{ carries: [SWIFT.id] }, FAR]),
      scene([{ carries: [OWL.id] }, FAR]),
    ];

    expect(hashSim(swift)).toBe(hashByBytes(swift));
    expect(hashSim(swift)).not.toBe(hashSim(owl));
  });

  it('comes out the same when a recording that takes one and drinks it is replayed', () => {
    const made = setup([{}, FAR], [lying(SWIFT, 1)]);
    const sim = createSim({ ...made, world: new FakeWorld(made.boxes) });
    const recorder = createRecorder('test', made);
    for (let tick = 0; tick < 200; tick += 1) {
      const given = tick === 0 ? [interact()] : tick === 60 ? [drink(SWIFT)] : [];
      run(sim, 1, ...given);
      recorder.note(sim, given);
    }
    expect(lies(sim)).toHaveLength(1);

    const again = replay(recorder.file(sim), new FakeWorld(made.boxes));

    expect(again.differsAt).toBeNull();
    expect(hashSim(again.sim)).toBe(hashSim(sim));
  });
});
