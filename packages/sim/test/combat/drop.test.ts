// A find that somebody holds: it lies by his body once he has fallen (docs/design/combat.md#drops).
import type { Item, RoomDoorway, RoomFind } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  type Box,
  carriedOf,
  type CharacterSpawn,
  createSim,
  describeCombat,
  findOf,
  handOf,
  hashSim,
  liesAt,
  type Sim,
  type SimEvent,
  type SimRules,
} from '../../src';
import { beginFall } from '../../src/combat/fall';
import type { RunningSim } from '../../src/sim';
import { FakeWorld } from '../../src/testing/fake-world';
import { hashByBytes } from '../reference/hash-by-bytes';
import { block, slab } from '../walks';
import { aim, GOBLIN, move, ofKind, placed, type Placed, RULES, run } from './fixtures';

/** The ticks of taking, by `RULES`: the 0.6 s of picking a thing up. */
const WORK = 36;
/** The ticks of a work at a door. */
const DOOR = 30;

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

type Start = Placed & { readonly y?: number; readonly potions?: number };

function spawnOf({ y = 0, potions, ...rest }: Start): CharacterSpawn {
  const spawn = placed(rest);
  return {
    ...spawn,
    position: { ...spawn.position, y },
    ...(potions !== undefined && { carries: Array<string>(potions).fill(POTION.id) }),
  };
}

/** A potion that the spawn at this place holds, stated at his start. */
const heldBy = (holder: number, { x = 0, y = 0, z = 0 }: Start = {}): RoomFind => ({
  item: POTION.id,
  position: { x, y, z },
  heldBy: holder,
});

/** A Warrior at the origin facing +x. */
const TAKER: Start = {};
/** A goblin that holds a potion, a metre ahead of him. */
const HOLDER: Start = { stats: GOBLIN, x: 1, facing: 180 };

/** How far ahead of its feet and to a side of its body a goblin's drop lies: 1.2 m high, 0.3 m round. */
const AHEAD = 0.7;
const SIDE = 0.45;
/** Where the drop of `HOLDER` lies once he has fallen: ahead of his feet, towards the taker. */
const BY_HIM = { x: 1 - AHEAD, y: 0, z: 0 };

interface Options {
  readonly finds?: readonly RoomFind[];
  readonly boxes?: readonly Box[];
  readonly doorways?: readonly RoomDoorway[];
}

function scene(
  characters: readonly Start[] = [TAKER, HOLDER],
  { finds = [heldBy(1, HOLDER)], boxes = [FLOOR], doorways }: Options = {},
): Sim {
  return createSim({
    seed: 1,
    world: new FakeWorld(boxes),
    boxes,
    lights: [],
    rules: WITH_ITEMS,
    characters: characters.map(spawnOf),
    finds,
    ...(doorways && { doorways }),
  });
}

const running = (sim: Sim): RunningSim => sim as RunningSim;
const interact = (character: number) => ({ kind: 'interact', character }) as const;
const potionsOf = (sim: Sim, character: number): number => carriedOf(sim, character, POTION.id);
const action = (sim: Sim, id: number): string => describeCombat(sim, id).action;

/** Takes the last of its health: it is counted dead at the end of the next tick. */
function fell(sim: Sim, id: number): void {
  (running(sim).combat[id] ?? expect.fail()).health = 0;
}

/** Fells him and runs the tick on which he is counted dead. */
function kill(sim: Sim, id = 1): void {
  fell(sim, id);
  run(sim, 1);
  expect(sim.characters[id]?.dead).toBe(true);
}

/** Holds the drop to lie at a place, but for rounding. */
function liesNear(sim: Sim, { x, y, z }: { x: number; y: number; z: number }): void {
  const at = whereIs(sim) ?? expect.fail();
  expect(at.x).toBeCloseTo(x, 9);
  expect(at.y).toBeCloseTo(y, 9);
  expect(at.z).toBeCloseTo(z, 9);
}

/** Where a find lies, or `null`. */
function whereIs(sim: Sim, find = 0): { x: number; y: number; z: number } | null {
  const out = { x: 0, y: 0, z: 0 };
  return liesAt(sim, find, out) ? out : null;
}

type Told = readonly (SimEvent & { tick: number })[];
const takes = (events: Told): (string | number)[][] =>
  events.flatMap((event) =>
    event.kind === 'took' ? [[event.tick, event.character, event.item]] : [],
  );

describe('a find that its holder lives with', () => {
  it('lies nowhere and is none for a hand', () => {
    const sim = scene();
    run(sim, 1, aim(0, 1, 0));

    expect(whereIs(sim)).toBeNull();
    expect(findOf(sim, 0)).toBe(-1);
    expect(handOf(sim, 0).work).toBe('none');
    const events = run(sim, WORK + 2, interact(0));
    expect(ofKind(events, 'refused')).toMatchObject([{ reason: 'nothing' }]);
    expect(takes(events)).toEqual([]);
    expect(potionsOf(sim, 0)).toBe(0);
  });

  it('is not refused as full to one who has no room for it', () => {
    const sim = scene([{ potions: 2 }, HOLDER]);

    const events = run(sim, 2, interact(0));

    expect(ofKind(events, 'refused')).toMatchObject([{ reason: 'nothing' }]);
  });

  it('writes nothing where it does not lie', () => {
    const out = { x: 7, y: 8, z: 9 };

    expect(liesAt(scene(), 0, out)).toBe(false);
    expect(liesAt(scene(), 1, out)).toBe(false);
    expect(out).toEqual({ x: 7, y: 8, z: 9 });
  });

  it('stops a run whose holder is no character of it', () => {
    expect(() => scene([TAKER, HOLDER], { finds: [heldBy(2)] })).toThrow(/hold/);
  });
});

describe('a find whose holder is dead', () => {
  it('is offered on the tick after his death, by his body and not by his start', () => {
    const sim = scene();
    // He walks off before he is felled.
    run(sim, 14, move(1, 0, 1));
    run(sim, 1, move(1, 0, 0));
    const body = { ...(sim.characters[1]?.position ?? expect.fail()) };
    expect(body.z).toBeGreaterThan(0.5);
    fell(sim, 1);
    expect(handOf(sim, 0).work).toBe('none');

    run(sim, 1);

    const { facing } = sim.characters[1] ?? expect.fail();
    const at = { x: body.x + AHEAD * facing.x, y: 0, z: body.z + AHEAD * facing.z };
    liesNear(sim, at);
    run(sim, 1, aim(0, at.x, at.z));
    expect(handOf(sim, 0)).toEqual({ work: 'find', thing: 0 });
    const events = run(sim, WORK + 1, interact(0));
    expect(takes(events)).toHaveLength(1);
    expect([findOf(sim, 0), potionsOf(sim, 0), whereIs(sim)]).toEqual([0, 1, null]);
  });

  it.each([0, 45, 90, 135, 180, 225, 270, 315])('is taken from %i degrees', (degrees) => {
    const radians = (degrees * Math.PI) / 180;
    // As far off as keeps clear of the holder's body at the start, and within reach.
    const x = BY_HIM.x + 1.47 * Math.cos(radians);
    const z = 1.47 * Math.sin(radians);
    // He faces away from it.
    const sim = scene([{ x, z, facing: degrees }, HOLDER]);
    kill(sim);

    run(sim, WORK + 1, interact(0));

    expect([findOf(sim, 0), potionsOf(sim, 0)]).toEqual([0, 1]);
  });

  it('is refused as full to one who has no room for it, and lies where it was', () => {
    const sim = scene([{ potions: 2 }, HOLDER]);
    kill(sim);

    expect(handOf(sim, 0).work).toBe('none');
    const events = run(sim, WORK + 2, interact(0));

    expect(ofKind(events, 'refused')).toMatchObject([{ reason: 'full' }]);
    liesNear(sim, BY_HIM);
  });

  it('comes down with one who dies in the air, and lies only once he has landed', () => {
    const up: Start = { ...HOLDER, y: 3 };
    const sim = scene([TAKER, up], { finds: [heldBy(1, up)] });
    const holder = running(sim).characters[1] ?? expect.fail();
    beginFall(running(sim), holder, WITH_ITEMS, 0);
    kill(sim);
    expect(action(sim, 1)).toBe('fall');

    expect(whereIs(sim)).toBeNull();
    expect(handOf(sim, 0).work).toBe('none');

    run(sim, 60);

    expect(action(sim, 1)).toBe('free');
    liesNear(sim, BY_HIM);
    expect(handOf(sim, 0).work).toBe('find');
  });
});

/**
 * A door that lies 1 m high over a floor at 2 m, in a wall across the hall, with the dead on its top
 * at 3 m. The taker stands beside it on a floor of 3 m, the opener below on the floor.
 */
const TRAP: readonly Box[] = [
  slab(-6.3, 6.3, -4.3, 4.3, 2),
  // Short of the door by more than the goblin's radius, or it would hang on this rim.
  slab(-3, -0.5, -4, 4, 3),
  block(-0.15, 0.15, -4.05, -0.95, 5),
  block(-0.15, 0.15, 0.95, 4.05, 5),
];
const TRAP_DOOR: RoomDoorway = {
  centre: { x: 0, y: 2.5, z: 0 },
  size: { x: 0.3, y: 1, z: 2 },
  between: [0, 1],
  door: 'shut',
};
const ABOVE: Start = { x: -1, y: 3 };
const BELOW: Start = { x: 1, y: 2, facing: 180 };
const ON_THE_DOOR: Start = { stats: GOBLIN, x: 0, y: 3 };

/** The three in the order of `list`, the holder dead on the door and the taker looking at him. */
function overTheDoor(list: readonly ('taker' | 'opener' | 'holder')[]) {
  const starts = { taker: ABOVE, opener: BELOW, holder: ON_THE_DOOR };
  const id = (who: keyof typeof starts): number => list.indexOf(who);
  const sim = scene(
    list.map((who) => starts[who]),
    { finds: [heldBy(id('holder'), ON_THE_DOOR)], boxes: TRAP, doorways: [TRAP_DOOR] },
  );
  kill(sim, id('holder'));
  // It lies to the side of the body, for ahead of its feet is past the edge of the door.
  liesNear(sim, { x: 0, y: 3, z: SIDE });
  run(sim, 1, aim(id('taker'), 0, SIDE));
  expect(handOf(sim, id('taker'))).toEqual({ work: 'find', thing: 0 });
  return { sim, id };
}

describe('a door that opens under the body', () => {
  it.each([
    ['is still falling', 1],
    // He begins just before the door gives way, and is done once the body is down, out of reach.
    ['has landed below', 25],
  ])('takes the find down, and a hand that was at it takes nothing when it %s', (_when, after) => {
    const { sim, id } = overTheDoor(['taker', 'opener', 'holder']);
    const taker = id('taker');

    run(sim, 1, interact(id('opener')));
    run(sim, after - 1);
    const events = [...run(sim, 1, interact(taker)), ...run(sim, WORK)];

    expect(ofKind(events, 'opened')).toHaveLength(after < DOOR ? 1 : 0);
    expect(takes(events)).toEqual([]);
    expect([findOf(sim, 0), potionsOf(sim, taker)]).toEqual([-1, 0]);
    run(sim, 60);
    liesNear(sim, { x: AHEAD, y: 2, z: 0 });
  });

  it('runs alike whoever is listed first', () => {
    const outcome = (list: Parameters<typeof overTheDoor>[0]) => {
      const { sim, id } = overTheDoor(list);
      run(sim, 1, interact(id('opener')));
      run(sim, 24);
      run(sim, WORK + 60, interact(id('taker')));
      return [findOf(sim, 0), potionsOf(sim, id('taker')), whereIs(sim)];
    };
    const nothingTaken = [-1, 0, { x: AHEAD, y: 2, z: 0 }];

    expect(outcome(['holder', 'opener', 'taker'])).toEqual(nothingTaken);
    expect(outcome(['taker', 'opener', 'holder'])).toEqual(nothingTaken);
  });
});

/** A goblin that faces +x from the origin, and somebody far off. */
function fallen(boxes: readonly Box[] = [FLOOR], facing = 0, stats = GOBLIN): Sim {
  const dead: Start = { stats, facing };
  const sim = scene([{ x: -5 }, dead], { finds: [heldBy(1, dead)], boxes });
  kill(sim);
  return sim;
}

/** Walls that stand ahead of it, to its right, which is +z, and to its left. */
const AHEAD_OF_IT = block(0.5, 1, -0.3, 0.3);
const RIGHT_OF_IT = block(-0.3, 0.3, 0.4, 1);
const LEFT_OF_IT = block(-0.3, 0.3, -1, -0.4);

describe('the place of a drop', () => {
  it.each([
    ['ahead of its feet', [FLOOR], { x: AHEAD, y: 0, z: 0 }],
    ['to its right of a wall ahead', [FLOOR, AHEAD_OF_IT], { x: 0, y: 0, z: SIDE }],
    [
      'to its left of walls ahead and to its right',
      [FLOOR, AHEAD_OF_IT, RIGHT_OF_IT],
      { x: 0, y: 0, z: -SIDE },
    ],
    [
      'at its body with walls all round',
      [FLOOR, AHEAD_OF_IT, RIGHT_OF_IT, LEFT_OF_IT],
      { x: 0, y: 0, z: 0 },
    ],
    // The floor ends under the flask, short of its middle.
    ['short of an edge ahead', [slab(-10, 0.65, -10, 10, 0)], { x: 0, y: 0, z: SIDE }],
    // A step that the flask would only touch.
    ['off a step ahead', [FLOOR, block(0.8, 2, -0.3, 0.3, 0.2)], { x: 0, y: 0, z: SIDE }],
  ] as const)('is %s', (_where, boxes, at) => {
    liesNear(fallen(boxes), at);
  });

  it('turns with the way that the body faces', () => {
    liesNear(fallen([FLOOR], 90), { x: 0, y: 0, z: AHEAD });
    // Its right is then towards −x.
    liesNear(fallen([FLOOR, block(-0.3, 0.3, 0.5, 1)], 90), { x: -SIDE, y: 0, z: 0 });
  });

  it('is as far off as the body is long, and as wide', () => {
    const brute = { ...GOBLIN, height: 2.1, radius: 0.55 };

    liesNear(fallen([FLOOR], 0, brute), { x: 1.15, y: 0, z: 0 });
    liesNear(fallen([FLOOR, block(0.9, 2, -0.3, 0.3)], 0, brute), { x: 0, y: 0, z: 0.7 });
  });

  it('is offered to a hand that reaches it and not the body', () => {
    const dead: Start = { stats: GOBLIN, facing: 0 };
    const sim = scene([{ x: 2, facing: 180 }, dead], { finds: [heldBy(1, dead)] });
    kill(sim);

    expect(handOf(sim, 0)).toEqual({ work: 'find', thing: 0 });
    run(sim, WORK + 1, interact(0));

    expect(potionsOf(sim, 0)).toBe(1);
  });

  it('is the same at every asking', () => {
    const sim = fallen([FLOOR, AHEAD_OF_IT]);
    const first = whereIs(sim);

    expect(whereIs(sim)).toEqual(first);
    // The dead do not turn.
    run(sim, 30, aim(1, -3, 3));
    expect(whereIs(sim)).toEqual(first);
  });
});

/**
 * A door ahead of the body, open, in a wall across the floor. The drop lies near its end, so that its
 * handle, in the middle, is far from a cursor on the drop.
 */
const WALL: readonly Box[] = [FLOOR, block(0.55, 0.85, -4, -0.2), block(0.55, 0.85, 1.8, 4)];
const DOORWAY: RoomDoorway = {
  centre: { x: 0.7, y: 1.5, z: 0.8 },
  size: { x: 0.3, y: 3, z: 2 },
  between: [0, 1],
  door: 'open',
};

describe('a door that shuts on the place of a drop', () => {
  it.each([
    ['on the side of the body, who still gets at it', { x: -0.6, z: 0.55, facing: 0 }, 1],
    ['on the other side, who no longer does', { x: 1.6, z: 0, facing: 180 }, 0],
  ])('moves it, and a hand that was at it takes it only %s', (_who, taker, potions) => {
    const dead: Start = { stats: GOBLIN, facing: 0 };
    // It can carry no more, so that its hand is for the door.
    const shutter: Start = { x: 1.6, z: 1.2, facing: 200, potions: 2 };
    const sim = scene([taker, dead, shutter], {
      finds: [heldBy(1, dead)],
      boxes: WALL,
      doorways: [DOORWAY],
    });
    kill(sim);
    run(sim, 1, aim(0, AHEAD, 0));
    liesNear(sim, { x: AHEAD, y: 0, z: 0 });
    expect(handOf(sim, 0).work).toBe('find');
    expect(handOf(sim, 2).work).toBe('shut');

    const events = [
      ...run(sim, 1, interact(2)),
      ...run(sim, 1, interact(0)),
      ...run(sim, WORK + 1),
    ];

    expect(ofKind(events, 'shut')).toHaveLength(1);
    expect(potionsOf(sim, 0)).toBe(potions);
    if (potions === 0) liesNear(sim, { x: 0, y: 0, z: SIDE });
  });
});

describe('a door that opens ahead of a body', () => {
  it('lets the drop lie ahead of its feet, where it lay to the side of the shut door', () => {
    const dead: Start = { stats: GOBLIN, facing: 0 };
    const sim = scene([{ x: -5 }, dead, { x: 1.6, z: 0.8, facing: 180 }], {
      finds: [heldBy(1, dead)],
      boxes: WALL,
      doorways: [{ ...DOORWAY, door: 'shut' }],
    });
    kill(sim);
    liesNear(sim, { x: 0, y: 0, z: SIDE });
    run(sim, 1, aim(2, 0.7, 0.8));

    const events = run(sim, DOOR + 1, interact(2));

    expect(ofKind(events, 'opened')).toHaveLength(1);
    liesNear(sim, { x: AHEAD, y: 0, z: 0 });
  });
});

describe('who is listed first', () => {
  it('decides nothing about a find that the dead hold', () => {
    const offered = (holderFirst: boolean) => {
      const list = holderFirst ? [HOLDER, TAKER] : [TAKER, HOLDER];
      const taker = holderFirst ? 1 : 0;
      const sim = scene(list, { finds: [heldBy(1 - taker, HOLDER)] });
      kill(sim, 1 - taker);
      const events = run(sim, WORK + 1, interact(taker));
      return [takes(events).map(([tick]) => tick), potionsOf(sim, taker)];
    };

    expect(offered(true)).toEqual(offered(false));
    expect(offered(true)).toEqual([[expect.any(Number)], 1]);
  });
});

describe('the hash of a run with a held find', () => {
  // Who holds it is in the setup and is no state.
  it('is that of the reference, and of a run in which it lies there', () => {
    const held = scene();
    const lying = scene([TAKER, HOLDER], { finds: [{ ...heldBy(1, HOLDER), heldBy: null }] });
    run(held, 30);
    run(lying, 30);

    expect(hashSim(held)).toBe(hashByBytes(held));
    expect(hashSim(held)).toBe(hashSim(lying));
  });
});
