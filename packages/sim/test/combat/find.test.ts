// The finds of a run and the hand that takes them (docs/design/combat.md#finds).
import type { Item, RoomFind, RoomTreasure } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  carriedOf,
  type CharacterSpawn,
  createRecorder,
  createSim,
  findOf,
  handOf,
  hashSim,
  itemOfFind,
  type LightPlacement,
  replay,
  type Setup,
  type Sim,
  type SimEvent,
  type SimRules,
  workOf,
} from '../../src';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import type { Box } from '../../src/world-query';
import { source } from '../fixtures';
import { hashByBytes } from '../reference/hash-by-bytes';
import { slab } from '../walks';
import { aim, dodge, GOBLIN, move, placed, type Placed, RULES, run } from './fixtures';

/** The ticks of taking, by `RULES`: the 0.6 s of picking a thing up. */
const WORK = 36;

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

const FLOOR = slab(-10, 10, -10, 10, 0);
const lying = (x: number, z: number): RoomFind => ({
  item: POTION.id,
  position: { x, y: 0, z },
  heldBy: null,
});
/** A metre ahead of a Warrior at the origin, who faces +x. */
const FLASK = lying(1, 0);
/** One far off, who is in nobody's way. */
const FAR: Placed = { stats: GOBLIN, x: 8, z: 8, facing: 180 };

type Taker = Placed & { readonly potions?: number };

interface Options {
  readonly finds?: readonly RoomFind[] | undefined;
  readonly treasures?: readonly RoomTreasure[];
  readonly lights?: readonly LightPlacement[];
  readonly boxes?: readonly Box[];
  readonly rules?: SimRules;
}

const spawnOf = ({ potions, ...rest }: Taker): CharacterSpawn => ({
  ...placed(rest),
  ...(potions !== undefined && { carries: Array<string>(potions).fill(POTION.id) }),
});

const potionsOf = (sim: Sim, character: number): number => carriedOf(sim, character, POTION.id);

function setup(
  characters: readonly Taker[],
  { boxes = [FLOOR], lights = [], treasures, rules = WITH_ITEMS, ...rest }: Options = {},
): Setup {
  const finds = 'finds' in rest ? rest.finds : [FLASK];
  return {
    seed: 1,
    boxes,
    lights,
    rules,
    characters: characters.map(spawnOf),
    ...(finds && { finds }),
    ...(treasures && { treasures }),
  };
}

function scene(characters: readonly Taker[], options?: Options): Sim {
  const made = setup(characters, options);
  return createSim({ ...made, world: new FakeWorld(made.boxes) });
}

const interact = (character: number) => ({ kind: 'interact', character }) as const;

type Told = readonly (SimEvent & { tick: number })[];
/** Who took what, each with its tick. */
const takes = (events: Told): (string | number)[][] =>
  events.flatMap((event) =>
    event.kind === 'took' ? [[event.tick, event.character, event.item]] : [],
  );
const of = (events: Told, kind: SimEvent['kind']) => events.filter((event) => event.kind === kind);

describe('the hand at a find', () => {
  it('finds it for one whom no brain commands, whatever his side', () => {
    expect(handOf(scene([{}, FAR]), 0)).toEqual({ work: 'find', thing: 0 });
    expect(handOf(scene([{ stats: GOBLIN }, FAR]), 0).work).toBe('find');
  });

  it.each([
    ['one that a brain commands', [{ control: 'brain' }, FAR], 'nothing'],
    ['one out of its reach', [{ x: -0.6 }, FAR], 'nothing'],
    ['one who carries two already', [{ potions: 2 }, FAR], 'full'],
  ] as const)('finds nothing for %s', (_who, characters, reason) => {
    const sim = scene(characters);

    expect(handOf(sim, 0).work).toBe('none');
    const events = run(sim, WORK + 2, interact(0));
    expect(of(events, 'refused')).toMatchObject([{ skill: 'interact', reason }]);
    expect(takes(events)).toEqual([]);
    expect(findOf(sim, 0)).toBe(-1);
  });

  // It stands up from its floor, so a cursor that rests on it lies on the floor behind it: the hand
  // takes it from all round, with the aim there.
  it.each([0, 45, 90, 135, 180, 225, 270, 315])('takes it from %i degrees', (degrees) => {
    const radians = (degrees * Math.PI) / 180;
    const x = 1 + Math.cos(radians);
    const z = Math.sin(radians);
    // He faces away from it.
    const sim = scene([{ x, z, facing: degrees }, FAR]);
    // Where the cursor is that rests on the flask, seen from the far side of it.
    run(sim, 1, aim(0, 1 - 0.2 * Math.cos(radians), -0.2 * Math.sin(radians)));

    expect(handOf(sim, 0).work).toBe('find');
    run(sim, WORK + 1, interact(0));
    expect([findOf(sim, 0), potionsOf(sim, 0)]).toEqual([0, 1]);
  });

  it('takes the nearer of two, to where it aims', () => {
    const sim = scene([{}, FAR], { finds: [lying(1, 0.6), lying(1, -0.6)] });

    run(sim, 1, aim(0, 1, -1));
    expect(handOf(sim, 0)).toEqual({ work: 'find', thing: 1 });
    run(sim, 1, aim(0, 1, 1));
    expect(handOf(sim, 0)).toEqual({ work: 'find', thing: 0 });
  });

  it('takes it before a wall torch that is nearer to where it aims', () => {
    const lights = [{ source: source(), position: { x: 1.4, y: 1.5, z: 0 }, lit: true }];
    const sim = scene([{}, FAR], { lights });
    run(sim, 1, aim(0, 1.4, 0));

    expect(handOf(sim, 0).work).toBe('find');
  });

  it('gives way to a treasure that is nearer to the aim, and the other way round', () => {
    const treasures = [{ position: { x: 1, y: 0, z: 0.8 }, worth: 100 }];
    const sim = scene([{}, FAR], { treasures });

    run(sim, 1, aim(0, 1, 0.8));
    expect(handOf(sim, 0).work).toBe('treasure');
    run(sim, 1, aim(0, 1, 0));
    expect(handOf(sim, 0).work).toBe('find');
  });

  it('is none for a hand that has no room for it, and hides nothing behind it', () => {
    const lights = [{ source: source(), position: { x: 1.4, y: 1.5, z: 0 }, lit: true }];
    const sim = scene([{ potions: 2 }, FAR], { lights });
    run(sim, 1, aim(0, 1, 0));

    expect(handOf(sim, 0)).toEqual({ work: 'quench', thing: 0 });
  });

  it('does not get at one behind a wall', () => {
    const wall = { centre: { x: 0.6, y: 1.5, z: 0 }, size: { x: 0.1, y: 3, z: 2 } };

    expect(handOf(scene([{}, FAR], { boxes: [FLOOR, wall] }), 0).work).toBe('none');
  });

  it('finds nothing in a run without finds', () => {
    expect(handOf(scene([{}, FAR], { finds: [] }), 0).work).toBe('none');
    expect(handOf(scene([{}, FAR], { finds: undefined }), 0).work).toBe('none');
    expect(findOf(scene([{}, FAR], { finds: [] }), 0)).toBeNull();
    expect(findOf(scene([{}, FAR]), 1)).toBeNull();
  });

  it('says what lies there', () => {
    expect(itemOfFind(scene([{}, FAR]), 0)).toBe(POTION.id);
    expect(itemOfFind(scene([{}, FAR]), 1)).toBeNull();
    expect(itemOfFind(scene([{}, FAR], { finds: [] }), 0)).toBeNull();
  });
});

describe('taking a find', () => {
  it('takes as long as picking a thing up, is heard by nobody and is told', () => {
    const sim = scene([{}, FAR]);

    const began = run(sim, 1, interact(0));
    expect([workOf(sim, 0), sim.characters[0]?.noise]).toEqual(['find', 0]);
    const waited = run(sim, WORK - 1);
    expect(takes([...began, ...waited])).toEqual([]);
    expect([findOf(sim, 0), potionsOf(sim, 0)]).toEqual([-1, 0]);

    const events = run(sim, 1);

    expect(events.filter(({ kind }) => kind === 'took')).toEqual([
      { kind: 'took', character: 0, item: 'find', at: { x: 0, y: 0, z: 0 }, tick: WORK + 1 },
    ]);
    expect([findOf(sim, 0), potionsOf(sim, 0)]).toEqual([0, 1]);
  });

  it('gives him no more than the most that he can carry', () => {
    const sim = scene([{}, FAR], { finds: [lying(1, 0), lying(1, 0.3), lying(1, -0.3)] });

    for (let press = 0; press < 3; press += 1) run(sim, WORK + 1, interact(0));

    expect(potionsOf(sim, 0)).toBe(2);
    expect([0, 1, 2].filter((find) => findOf(sim, find) === 0)).toHaveLength(2);
    expect(handOf(sim, 0).work).toBe('none');
  });

  it('leaves nothing for a hand, his own or another', () => {
    const sim = scene([{}, { x: 1, z: 1, facing: 270 }, FAR]);
    run(sim, WORK + 1, interact(0));

    expect([handOf(sim, 0).work, handOf(sim, 1).work]).toEqual(['none', 'none']);
    expect(takes(run(sim, WORK + 2, interact(1)))).toEqual([]);
    expect(findOf(sim, 0)).toBe(0);
  });

  // As any picking up: only a dodge or a blow takes so short a work away.
  it('is not broken off by a step, and is by a dodge', () => {
    const [walks, dodges] = [scene([{}, FAR]), scene([{}, FAR])];
    run(walks, 10, interact(0));
    run(dodges, 10, interact(0));

    expect(takes(run(walks, WORK, move(0, -1, 0)))).toHaveLength(1);
    expect(takes(run(dodges, WORK, dodge(0)))).toEqual([]);
    expect(potionsOf(dodges, 0)).toBe(0);
  });
});

describe('two hands at one find', () => {
  const NEAR: Placed = { x: 0.5 };
  const FARTHER: Placed = { x: 1, z: 1.2, facing: 270 };

  it.each([
    ['first', [NEAR, FARTHER], 0],
    ['last', [FARTHER, NEAR], 1],
  ] as const)('the nearer takes it, listed %s', (_listed, characters, nearer) => {
    const sim = scene([...characters, FAR]);

    const events = run(sim, WORK + 1, interact(0), interact(1));

    expect(takes(events)).toEqual([[WORK + 1, nearer, 'find']]);
    expect([findOf(sim, 0), potionsOf(sim, nearer), potionsOf(sim, 1 - nearer)]).toEqual([
      nearer,
      1,
      0,
    ]);
  });

  it.each([true, false])(
    'one who began later gets nothing, though his hand was at it (listed first: %s)',
    (first) => {
      const sim = scene([...(first ? [NEAR, FARTHER] : [FARTHER, NEAR]), FAR]);
      const [early, late] = first ? [1, 0] : [0, 1];
      const events = [...run(sim, 5, interact(early)), ...run(sim, WORK + 10, interact(late))];

      expect(takes(events)).toEqual([[WORK + 1, early, 'find']]);
      expect([findOf(sim, 0), potionsOf(sim, late)]).toEqual([early, 0]);
    },
  );
});

describe('the hash of a run with finds', () => {
  const after = (sim: Sim): Sim => {
    run(sim, 30);
    return sim;
  };

  it('is that of a run without any where there is none, to the last bit', () => {
    const without = after(scene([{}, FAR], { finds: undefined, rules: RULES }));
    const empty = after(scene([{}, FAR], { finds: [] }));

    expect((empty as RunningSim).finds).toBeNull();
    expect(hashSim(empty)).toBe(hashSim(without));
    expect(hashSim(empty)).toBe(hashByBytes(empty));
  });

  it('is that of the reference, and says who has taken what', () => {
    const [sim, other] = [scene([{}, FAR]), scene([{}, FAR])];
    expect(hashSim(sim)).toBe(hashByBytes(sim));
    expect(hashSim(sim)).toBe(hashSim(other));

    (sim as unknown as { finds: { takenBy: number[] } }).finds.takenBy[0] = 0;

    expect(hashSim(sim)).toBe(hashByBytes(sim));
    expect(hashSim(sim)).not.toBe(hashSim(other));
  });

  it('comes out the same when a recording that takes one is replayed', () => {
    const made = setup([{}, FAR]);
    const sim = createSim({ ...made, world: new FakeWorld(made.boxes) });
    const recorder = createRecorder('test', made);
    for (let tick = 0; tick < 90; tick += 1) {
      const given = tick === 0 ? [interact(0)] : [];
      run(sim, 1, ...given);
      recorder.note(sim, given);
    }
    expect(potionsOf(sim, 0)).toBe(1);
    const file = recorder.file(sim);

    const again = replay(file, new FakeWorld(made.boxes));

    expect(again.differsAt).toBeNull();
    expect(potionsOf(again.sim, 0)).toBe(1);
    expect(file.setup.finds).toEqual([FLASK]);
  });
});

describe('a find without the rules of its item', () => {
  it.each([
    ['rules without items', RULES],
    ['rules of another item', { ...RULES, items: { other: { ...POTION, id: 'other' } } }],
  ])('stops a run with %s', (_what, rules) => {
    expect(() => scene([{}, FAR], { rules })).toThrow(/potion/);
  });
});
