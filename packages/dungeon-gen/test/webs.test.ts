// Where webs hang: across ways, one on each loop that has a doorway for it, and on no other
// doorway; and over things, in side rooms alone.
import type { DungeonKind, RoomLight, Template } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { type Dungeon, type DungeonPlan, generate } from '../src';
import { BIG, DEN, FILLED, STAIR_X, STAIR_Z, template, TEMPLATES } from './fixtures';

/**
 * The filled kind with the doors of the catacombs, so many webs on each loop, and over so large a
 * share of the things of the side rooms.
 */
const kindOf = (perLoop: number, over = 0): DungeonKind => ({
  ...FILLED,
  doors: { into: ['main', 'side', 'exit'] },
  webs: { perLoop, over },
});

/** The same stairs with two doorways more, so that a loop can end on one. */
const forked = (plain: Template): Template => {
  const [{ plug }] = plain.sockets;
  const sockets = template({
    id: plain.id,
    kind: 'stair',
    cells: [plain.cells.x, plain.cells.z],
    doors: [
      ['-x', 0, 1],
      ['+x', 0, 0],
      ['-z', 1],
      ['+z', 1],
    ],
  }).sockets;
  return {
    ...plain,
    sockets: [
      ...plain.sockets,
      ...sockets.slice(2).map((socket) => ({ ...socket, plug })),
    ] as Template['sockets'],
  };
};
const WITH_FORKS = TEMPLATES.map((each) =>
  each === STAIR_X || each === STAIR_Z ? forked(each) : each,
);

const SEEDS = 500;
const dungeonsOf = (templates: readonly Template[]): readonly Dungeon[] =>
  Array.from({ length: SEEDS }, (_, seed) => generate(seed, kindOf(1), templates));
const DUNGEONS = dungeonsOf(TEMPLATES);
const FORKED = dungeonsOf(WITH_FORKS);

/**
 * The places in the joins of the way of each loop. The joins that hold everything once come first; a
 * loop goes on to newer passages and ends where it comes back to an older template.
 */
function loopsOf({ templates, joins }: DungeonPlan): number[][] {
  const tree = templates.filter(({ part }) => part !== 'loop').length - 1;
  const loops: number[][] = [];
  let way: number[] = [];
  joins.slice(tree).forEach(({ ends: [a, b] }, i) => {
    way.push(tree + i);
    if (b.placed < a.placed) {
      loops.push(way);
      way = [];
    }
  });
  expect(way).toEqual([]);
  return loops;
}

const websOf = ({ room }: Dungeon): number[] =>
  room.doorways.flatMap(({ door }, i) => (door === 'web' ? [i] : []));

const partsAt = ({ templates, joins }: DungeonPlan, join: number): string[] =>
  (joins[join]?.ends ?? []).map(({ placed }) => templates[placed]?.part ?? '');

/** Whether a web may hang at a join: no door there, and no entrance or stair beside it. */
function takes(plan: DungeonPlan, join: number): boolean {
  return partsAt(plan, join).every(
    (part) => !['main', 'side', 'exit', 'entrance', 'stair'].includes(part),
  );
}

/** How many templates one can come to from the entrance without passing a web. */
function reached({ room, plan }: Dungeon): number {
  const seen = new Set([0]);
  for (const here of seen) {
    plan.joins.forEach(({ ends: [a, b] }, i) => {
      if (room.doorways[i]?.door === 'web') return;
      if (a.placed === here) seen.add(b.placed);
      if (b.placed === here) seen.add(a.placed);
    });
  }
  return seen.size;
}

describe('the webs of a dungeon', () => {
  it('hang on one doorway of each loop that has one for it, and on no other', () => {
    for (const dungeon of [...DUNGEONS, ...FORKED]) {
      const { plan } = dungeon;
      const webs = websOf(dungeon);
      const loops = loopsOf(plan);
      const named = `seed ${String(plan.seed)}`;

      for (const way of loops) {
        const open = way.filter((join) => takes(plan, join));
        const hung = way.filter((join) => webs.includes(join));

        expect(hung, named).toHaveLength(Math.min(1, open.length));
        expect(open, named).toEqual(expect.arrayContaining(hung));
      }
      expect(loops.flat(), named).toEqual(expect.arrayContaining(webs));
    }
  });

  it('leave every template to be got to with all of them taken for walls', () => {
    for (const dungeon of [...DUNGEONS, ...FORKED]) {
      expect(reached(dungeon), `seed ${String(dungeon.plan.seed)}`).toBe(
        dungeon.plan.templates.length,
      );
    }
    expect(DUNGEONS.filter((dungeon) => websOf(dungeon).length > 0).length).toBeGreaterThan(100);
  });

  it('hang at no doorway of the entrance or of a stair, where a loop ends there', () => {
    for (const [dungeons, part] of [
      [DUNGEONS, 'entrance'],
      [FORKED, 'stair'],
    ] as const) {
      let asked = 0;
      for (const dungeon of dungeons) {
        const { plan } = dungeon;
        const there = loopsOf(plan)
          .flat()
          .filter((join) => partsAt(plan, join).includes(part));
        asked += there.length;

        expect(websOf(dungeon).filter((join) => there.includes(join))).toEqual([]);
      }
      // The case comes up.
      expect(asked, part).toBeGreaterThan(0);
    }
  });

  it('take any of the doorways of a loop', () => {
    const places = DUNGEONS.flatMap((dungeon) => {
      const webs = websOf(dungeon);
      return loopsOf(dungeon.plan).flatMap((way) => {
        const open = way.filter((join) => takes(dungeon.plan, join));
        return open.length === 3 ? open.flatMap((join, i) => (webs.includes(join) ? [i] : [])) : [];
      });
    });

    expect(new Set(places)).toEqual(new Set([0, 1, 2]));
  });

  it('are the same for the same seed', () => {
    for (const { plan, room } of DUNGEONS.slice(0, 20)) {
      expect(generate(plan.seed, kindOf(1), TEMPLATES)).toEqual({ plan, room });
    }
  });

  it('change nothing but the doorway that they hang in, and are none where the kind says so', () => {
    for (const { plan, room } of DUNGEONS.slice(0, 100)) {
      const bare = generate(plan.seed, kindOf(0), TEMPLATES);

      expect(bare.plan).toEqual(plan);
      expect(websOf(bare)).toEqual([]);
      expect({
        ...room,
        doorways: room.doorways.map((doorway) =>
          doorway.door === 'web' ? { ...doorway, door: 'none' } : doorway,
        ),
      }).toEqual(bare.room);
    }
  });
});

const unlit = (source: string, x: number): RoomLight => ({
  source,
  position: { x, y: 2, z: 1 },
  lit: false,
  mount: 'none',
  towards: null,
  carriedBy: null,
});

/** A side room with a lit light before two unlit ones, and a main room with an unlit one too. */
const DARK: readonly Template[] = TEMPLATES.map((each) => {
  if (each === DEN) {
    const lit = { ...unlit('torch', 1), lit: true };
    return { ...each, lights: [lit, unlit('torch', 2), unlit('brazier', 3)] };
  }
  return each === BIG ? { ...each, lights: [unlit('brazier', 4)] } : each;
});

const darkOf = (seed: number, over: number): Dungeon => generate(seed, kindOf(1, over), DARK);

/** All that a web can hang over in the side rooms, in the order of the plan. */
function thingsOfSides({ plan }: Dungeon): Dungeon['room']['webs'] {
  const things: Dungeon['room']['webs'][number][] = [];
  let lights = 0;
  let treasures = 0;
  plan.templates.forEach(({ template: id, part }, placed) => {
    const own = DARK.find((each) => each.id === id) ?? expect.fail(id);
    const marks = plan.marks.filter((mark) => mark.placed === placed && mark.mark === 'treasure');
    if (part === 'side') {
      marks.forEach((_, i) => things.push({ over: 'treasure', thing: treasures + i }));
      own.lights.forEach((light, i) => {
        if (!light.lit) things.push({ over: 'light', thing: lights + i });
      });
    }
    treasures += marks.length;
    lights += own.lights.length;
  });
  return things;
}

describe('the webs over things of a dungeon', () => {
  it('are over every treasure and unlit light of the side rooms where the share is all', () => {
    let lights = 0;
    for (let seed = 0; seed < 100; seed++) {
      const dungeon = darkOf(seed, 1);
      const things = thingsOfSides(dungeon);
      lights += things.filter(({ over }) => over === 'light').length;

      expect(dungeon.room.webs, `seed ${String(seed)}`).toEqual(things);
    }
    // The case comes up.
    expect(lights).toBeGreaterThan(100);
  });

  it('are some of those with a share between, and none where the kind says so', () => {
    let [hung, all] = [0, 0];
    for (let seed = 0; seed < 100; seed++) {
      const some = darkOf(seed, 0.5).room.webs;
      const things = thingsOfSides(darkOf(seed, 0.5));
      hung += some.length;
      all += things.length;

      expect(things, `seed ${String(seed)}`).toEqual(expect.arrayContaining([...some]));
      expect(darkOf(seed, 0).room.webs).toEqual([]);
    }
    expect(hung / all).toBeGreaterThan(0.4);
    expect(hung / all).toBeLessThan(0.6);
  });

  it('move nothing else: no layout, group, find, light or doorway', () => {
    for (let seed = 0; seed < 100; seed++) {
      const bare = darkOf(seed, 0);
      const webbed = darkOf(seed, 0.5);

      expect(webbed.plan).toEqual(bare.plan);
      expect({ ...webbed.room, webs: [] }).toEqual(bare.room);
    }
  });

  it('are the same for the same seed', () => {
    expect(darkOf(3, 0.5)).toEqual(darkOf(3, 0.5));
  });
});
