// The way of the player through a dungeon (`whole-way.ts`): what he sets out to do, and that what
// he cannot do is told. Whole ways through dungeons are in `tests/proof/`.
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import { entry, PIECES, ROOMS } from '../src/content';
import { createFight } from '../src/duel';
import { dungeonOf } from '../src/dungeon';
import { boxesOf } from '../src/world/pieces';
import { type Errand, everyRoom, everyRoomAndFinds, goThrough, wayOut } from './whole-way';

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
    spawns: practice.spawns.filter(({ control }) => control === 'player'),
  };

  it('tells what he did not come to, and goes on to the rest', () => {
    const sim = createFight(bare, 1, new FakeWorld(boxesOf(bare, PIECES)));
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
