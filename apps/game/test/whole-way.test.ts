// The way of the player through a dungeon (`whole-way.ts`): what he sets out to do, and that what
// he cannot do is told. Whole ways through dungeons are in `tests/proof/`.
import { carriedOf, describeCombat, type Sim, simOf, step } from '@mastema/sim';
import { FakeWorld, hurt } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { BURNABLES, entry, ITEMS, PIECES, POTION, ROOMS } from '../src/content';
import { createFight, setupOf } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { boxesOf } from '../src/world/pieces';
import { withDrop, withFindsOf, withoutHeld, withPotions } from './rooms';
import {
  byThePotions,
  type Errand,
  everyRoom,
  everyRoomAndFinds,
  goThrough,
  wayOut,
} from './whole-way';

const potionsOf = (sim: Sim, character: number): number => carriedOf(sim, character, POTION);

describe('what he sets out to do', () => {
  const dungeon = dungeonOf(1);
  const { plan, room } = dungeon;

  it('is every room of the dungeon and every treasure, and then the way out', () => {
    const errands = everyRoom(dungeon);

    // Each names the template that it is in by its place in the plan.
    const visited = new Set(errands.flatMap(({ what }) => / (\d+)$/.exec(what)?.[1] ?? []));
    expect(visited.size).toBe(plan.templates.length);
    const taken = errands.flatMap(({ work }) => (typeof work === 'number' ? [work] : []));
    expect(taken.sort()).toEqual(room.treasures.map((_, place) => place));
    expect(errands.at(-1)).toEqual(wayOut(dungeon)[0]);
    expect(errands.filter(({ work }) => work === 'leave')).toHaveLength(1);
  });

  it('is every find too where he is asked to, and else the same way', () => {
    const errands = everyRoomAndFinds(dungeon);

    const taken = errands.flatMap(({ work }) => (typeof work === 'object' ? [work.find] : []));
    expect(taken.sort()).toEqual(room.finds.map((_, place) => place));
    expect(taken.length).toBeGreaterThan(0);
    expect(errands.filter(({ work }) => typeof work !== 'object')).toEqual(everyRoom(dungeon));
  });

  it('has the axe among the finds, once', () => {
    const taken = everyRoomAndFinds(dungeon).flatMap(({ work }) =>
      typeof work === 'object' ? [room.finds[work.find]?.item] : [],
    );

    expect(taken.filter((item) => item === 'axe')).toEqual(['axe']);
  });

  it('is the healing potions alone for one who goes by them, and then the way out', () => {
    const errands = byThePotions(dungeon);

    const taken = errands.flatMap(({ work }) => (typeof work === 'object' ? [work.find] : []));
    expect(taken).toHaveLength(errands.length - 1);
    // Those that lie there: what guards hold, he who goes by the potions does not know of.
    expect(taken.map((find) => room.finds[find]?.item)).toEqual(
      room.finds.filter(({ item, heldBy }) => item === POTION && heldBy === null).map(() => POTION),
    );
    expect(taken.length).toBeLessThan(room.finds.length);
    expect(errands.at(-1)).toEqual(wayOut(dungeon)[0]);
  });
});

describe('the way', () => {
  const practice = entry(ROOMS, 'practice');
  const floor = {
    centre: { x: 0, y: -0.2, z: 0 },
    size: { x: 8, y: 0.4, z: 8 },
    stone: 'floor',
  } as const;
  const bare = {
    ...practice,
    boxes: [floor],
    pieces: [],
    lights: [],
    finds: [],
    webs: [],
    spawns: practice.spawns.filter(({ control }) => control === 'player'),
  };

  it('tells what he did not come to, and goes on to the rest', () => {
    const sim = createFight(bare, 1, new FakeWorld(boxesOf(bare, PIECES, BURNABLES)));
    const errands: Errand[] = [
      { what: 'a place in the air', at: { x: 2, y: 3, z: 0 }, work: 'pass' },
      { what: 'a place on the floor', at: { x: -2, y: 0, z: 1 }, work: 'pass' },
    ];

    const way = goThrough(sim, errands);

    expect(way).toMatchObject({
      end: 'nothing left to do, and still inside',
      missed: ['a place in the air'],
    });
    const { x, z } = sim.characters[0]?.position ?? { x: 0, z: 0 };
    expect(Math.hypot(x + 2, z - 1)).toBeLessThan(1);
  });
});

describe('what the dead have dropped', () => {
  const practice = withDrop(entry(ROOMS, 'practice'));
  const errands: Errand[] = [
    // What it says of the place counts for nothing: he goes to where the drop lies.
    { what: 'the potion of the dummy', at: { x: 3, y: 0, z: 3 }, work: { find: 0 } },
    { what: 'a place on the floor', at: { x: 2, y: 0, z: 1 }, work: 'pass' },
  ];
  const gone = (felled: boolean, potions = 0, missing = 0) => {
    const setup = withPotions(potions)(setupOf(practice, 1));
    const sim = simOf(setup, new FakeWorld(boxesOf(practice, PIECES, BURNABLES)));
    if (felled) hurt(sim, 1, 1000);
    hurt(sim, 0, missing);
    step(sim);
    const { missed } = goThrough(sim, errands);
    return { missed, carried: potionsOf(sim, 0) };
  };

  it('is taken once its holder has fallen, and left out while he lives', () => {
    expect(gone(true)).toEqual({ missed: [], carried: 1 });
    expect(gone(false)).toEqual({ missed: [], carried: 0 });
  });

  it('is made room for by drinking, where he is hurt', () => {
    expect(gone(true, 2, 10)).toEqual({ missed: [], carried: 2 });
  });

  it('is told as missed where he can carry no more and is not hurt', () => {
    expect(gone(true, 2)).toEqual({ missed: ['the potion of the dummy'], carried: 2 });
  });
});

describe('the potions on his way', () => {
  const room = withoutHeld(entry(ROOMS, 'practice'));
  const alone = { ...room, spawns: room.spawns.filter(({ control }) => control === 'player') };
  const errands = room.finds.flatMap(({ item, position }, find): Errand[] =>
    item === POTION ? [{ what: `the potion ${String(find)}`, at: position, work: { find } }] : [],
  );
  /** Sends him for both potions with so much health missing. */
  const fetched = (missing: number, drinks: boolean) => {
    const sim = createFight(alone, 1, new FakeWorld(boxesOf(alone, PIECES, BURNABLES)));
    hurt(sim, 0, missing);
    const { missed } = goThrough(sim, errands, undefined, { drinks });
    return { missed, left: potionsOf(sim, 0), missing: 100 - describeCombat(sim, 0).health };
  };

  it('are picked up, and drunk while so much is missing that nothing is wasted', () => {
    expect(fetched(90, true)).toEqual({ missed: [], left: 0, missing: 10 });
    expect(fetched(79, true)).toEqual({ missed: [], left: 1, missing: 39 });
    expect(fetched(39, true)).toEqual({ missed: [], left: 2, missing: 39 });
  });

  // He carries one elixir: to take the next, he drinks the one before it.
  it('lets him take every elixir of the room, by drinking each before the next', () => {
    const sim = createFight(alone, 1, new FakeWorld(boxesOf(alone, PIECES, BURNABLES)));
    const elixirs = room.finds.flatMap(({ item, position }, find): Errand[] =>
      entry(ITEMS, item).slot === 'elixir' ? [{ what: item, at: position, work: { find } }] : [],
    );
    const drunk: string[] = [];

    const { missed } = goThrough(sim, elixirs, () => {
      for (const event of sim.events) if (event.kind === 'drank') drunk.push(event.item);
    });

    expect(elixirs.length).toBeGreaterThan(1);
    expect(missed).toEqual([]);
    expect(drunk).toEqual(elixirs.slice(0, -1).map(({ what }) => what));
  });

  // A weapon is not drunk: to use the one that he carries would change to it.
  it('never have him change his weapon to make room for one', () => {
    const armed = withFindsOf(alone, ['axe']);
    const setup = setupOf(armed, 1);
    const sim = simOf(
      {
        ...setup,
        characters: setup.characters.map((spawn) => ({ ...spawn, carries: ['axe'] })),
      },
      new FakeWorld(boxesOf(armed, PIECES, BURNABLES)),
    );
    hurt(sim, 0, 10);
    const at = armed.finds[0]?.position ?? { x: 0, y: 0, z: 0 };
    const told: string[] = [];

    const { missed } = goThrough(sim, [{ what: 'another axe', at, work: { find: 0 } }], () => {
      for (const { kind } of sim.events) told.push(kind);
    });

    expect(missed).toEqual(['another axe']);
    expect(told).not.toContain('wielded');
  });

  it('are only carried by one who is not to drink', () => {
    expect(fetched(90, false)).toEqual({ missed: [], left: 2, missing: 90 });
  });

  it('are drunk after the fight in which he was hurt, not in it', () => {
    const fight = entry(ROOMS, 'duel');
    const setup = withPotions(2)(setupOf(fight, 2));
    const sim = simOf(setup, new FakeWorld(boxesOf(fight, PIECES, BURNABLES)));
    /** For each tick on which somebody hunted him, how many potions he had left. */
    const hunted: number[] = [];

    // To where the goblin stands, and back.
    const places = [...fight.spawns].reverse().map(({ character, position }): Errand => {
      return { what: `where the ${character} began`, at: position, work: 'pass' };
    });
    goThrough(
      sim,
      places,
      (_, hunters) => {
        if (hunters.length === 0) return;
        if (hunted.length === 0) hurt(sim, 0, 50);
        hunted.push(potionsOf(sim, 0));
      },
      { drinks: true },
    );

    expect(hunted.length).toBeGreaterThan(60);
    expect(hunted.every((left) => left === 2)).toBe(true);
    expect(potionsOf(sim, 0)).toBeLessThan(2);
  });
});
