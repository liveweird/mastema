// Who stands in a dungeon (docs/milestones/m4-filling.md, slice 20a), with templates and groups of
// the tests' own. The same over the real content is in tests/dungeons.test.ts.
import type { DungeonKind, Spawn, Template } from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import { type Dungeon, generate, type Position } from '../src';
import { BIG, DEN, detailed, FILLED, KIND, LONG, member, TEMPLATES } from './fixtures';

const SEEDS = Array.from({ length: 150 }, (_, seed) => seed);
const filled = (templates: readonly Template[] = TEMPLATES, kind = FILLED): Dungeon[] =>
  SEEDS.map((seed) => generate(seed, kind, templates));
const DUNGEONS = filled();

/** The seeds that a check fails for. */
const failing = (
  check: (dungeon: Dungeon) => boolean,
  dungeons: readonly Dungeon[] = DUNGEONS,
): number[] => dungeons.filter((dungeon) => !check(dungeon)).map(({ plan }) => plan.seed);

/** A room of a plan with those who begin in it. */
function groups({ room, plan }: Dungeon): { placed: number; part: string; spawns: Spawn[] }[] {
  return plan.fights.map(({ placed, spawns }) => ({
    placed,
    part: plan.templates[placed]?.part ?? '',
    spawns: spawns.map((index) => room.spawns[index] as Spawn),
  }));
}

const names = (spawns: readonly Spawn[]): string =>
  spawns.map(({ character }) => character).join('+');

const flat = (a: Position, b: Position): number => Math.hypot(a.x - b.x, a.z - b.z);

/** The marks of one kind of a placed template. */
const marksOf = ({ plan }: Dungeon, placed: number, ...kinds: string[]): Position[] =>
  plan.marks
    .filter((mark) => mark.placed === placed && kinds.includes(mark.mark))
    .map(({ position }) => position);

/** The corner of a placed template, by its area, which begins 0.3 m under its lowest floor. */
function cornerOf({ room }: Dungeon, placed: number): Position {
  const area = room.areas[placed];
  if (!area) throw new Error('A template has an area');
  const { centre, size } = area;
  return { x: centre.x - size.x / 2, y: centre.y - size.y / 2 + 0.3, z: centre.z - size.z / 2 };
}

/** The nearest of eight directions from one place to another, in degrees from +x to +z. */
const towards = (from: Position, to: Position): number =>
  ((Math.round((Math.atan2(to.z - from.z, to.x - from.x) * 4) / Math.PI) + 8) % 8) * 45;

describe('who stands in a dungeon', () => {
  it('is nobody where the table is empty', () => {
    expect(
      failing(
        ({ room, plan }) => room.spawns.length === 0 && plan.fights.length === 0,
        filled(TEMPLATES, KIND),
      ),
    ).toEqual([]);
  });

  it('gives the halls their groups in order from the entrance, and the last group again', () => {
    const wanted = ['first', 'second', 'third+fourth', 'third+fourth'];
    expect(
      failing((dungeon) => {
        const { plan } = dungeon;
        const halls = groups(dungeon).filter(
          ({ part, placed }) => part === 'main' && placed !== plan.beforeExit,
        );
        const main = plan.templates.filter(({ part }) => part === 'main').length;
        return (
          halls.length === main - 1 && halls.every(({ spawns }, i) => names(spawns) === wanted[i])
        );
      }),
    ).toEqual([]);
    // Some have more halls than the table has groups.
    expect(
      DUNGEONS.some((dungeon) => groups(dungeon).filter((g) => g.part === 'main').length > 4),
    ).toBe(true);
  });

  it('gives the room before the exit a group of its own', () => {
    expect(
      failing((dungeon) => {
        const last = groups(dungeon).filter(({ placed }) => placed === dungeon.plan.beforeExit);
        return last.length === 1 && names(last[0]?.spawns ?? []) === 'last';
      }),
    ).toEqual([]);
  });

  it('draws the group of each side room from the list', () => {
    const drawn = DUNGEONS.flatMap((dungeon) =>
      groups(dungeon)
        .filter(({ part }) => part === 'side')
        .map(({ spawns }) => names(spawns)),
    );

    expect(new Set(drawn)).toEqual(new Set(['side-one', 'side-two']));
    // By its seed: the first side room is not the same in every dungeon.
    const first = DUNGEONS.map((dungeon) =>
      names(groups(dungeon).find(({ part }) => part === 'side')?.spawns ?? []),
    );
    expect(new Set(first)).toEqual(new Set(['side-one', 'side-two']));
    expect(
      failing(
        (dungeon) =>
          groups(dungeon).filter(({ part }) => part === 'side').length ===
          dungeon.plan.templates.filter(({ part }) => part === 'side').length,
      ),
    ).toEqual([]);
  });

  it('is in the halls and side rooms alone, each of them in one group', () => {
    expect(
      failing((dungeon) => {
        const all = dungeon.plan.fights.flatMap(({ spawns }) => spawns);
        return (
          groups(dungeon).every(({ part }) => part === 'main' || part === 'side') &&
          all.join() === dungeon.room.spawns.map((_, i) => i).join()
        );
      }),
    ).toEqual([]);
  });

  it('is commanded by a brain, with the character and personality of its group', () => {
    const { room } = DUNGEONS[0] as Dungeon;

    expect(room.spawns[0]).toMatchObject({ ...member('first'), control: 'brain' });
  });

  it('stands on a post or the middle of its own room, no two on one', () => {
    expect(
      failing((dungeon) => {
        const places = dungeon.room.spawns.map(({ position }) => JSON.stringify(position));
        return (
          new Set(places).size === places.length &&
          groups(dungeon).every(({ placed, spawns }) =>
            spawns.every(({ position }) =>
              marksOf(dungeon, placed, 'post', 'middle').some(
                (mark) => flat(mark, position) === 0 && mark.y === position.y,
              ),
            ),
          )
        );
      }),
    ).toEqual([]);
  });

  it('takes the posts in a drawn order', () => {
    const taken = new Set(
      DUNGEONS.flatMap((dungeon) =>
        groups(dungeon).flatMap(({ placed, spawns }) => {
          if (dungeon.plan.templates[placed]?.template !== BIG.id) return [];
          const corner = cornerOf(dungeon, placed);
          const [{ position }] = spawns as [Spawn];
          return [`${String(position.x - corner.x)},${String(position.z - corner.z)}`];
        }),
      ),
    );

    // Each of its three posts, and never its middle while a post is free.
    expect(taken).toEqual(new Set(['3,3', '9,3', '3,9']));
  });

  /** Halls with one post each, so that the second of a group has none. */
  const onePost = TEMPLATES.map((each) =>
    each.id === BIG.id || each.id === LONG.id
      ? { ...each, marks: each.marks.filter((mark, i) => mark.mark !== 'post' || i === 1) }
      : each,
  );
  const pairs: DungeonKind = {
    ...FILLED,
    fights: {
      halls: [[member('one'), member('two')]],
      beforeExit: [member('one'), member('two')],
      side: [],
    },
  };

  it('puts the one for whom no post is left at the middle', () => {
    expect(
      failing(
        (dungeon) =>
          groups(dungeon).every(({ placed, spawns }) => {
            const [first, second] = spawns;
            const [post] = marksOf(dungeon, placed, 'post');
            const [middle] = marksOf(dungeon, placed, 'middle');
            return (
              spawns.length === 2 &&
              JSON.stringify(first?.position) === JSON.stringify(post) &&
              JSON.stringify(second?.position) === JSON.stringify(middle)
            );
          }),
        filled(onePost, pairs),
      ),
    ).toEqual([]);
  });

  it('throws where a group is larger than the stands of its room', () => {
    const three = [member('one'), member('two'), member('three')];
    const crowded = { ...pairs, fights: { ...pairs.fights, halls: [three], beforeExit: three } };

    expect(() => generate(1, crowded, onePost)).toThrow(/stand/);
  });

  it('puts nobody into a side room where the list is empty', () => {
    expect(
      failing(
        (dungeon) => groups(dungeon).every(({ part }) => part === 'main'),
        filled(onePost, pairs),
      ),
    ).toEqual([]);
  });

  it('takes nothing from the order of the templates or of their sockets', () => {
    const turned = [...TEMPLATES].reverse().map((each) => ({
      ...each,
      sockets: [...each.sockets].reverse() as Template['sockets'],
    }));

    expect(
      failing(({ room, plan }) => {
        const other = generate(plan.seed, FILLED, turned);
        return (
          JSON.stringify(other.room.spawns) === JSON.stringify(room.spawns) &&
          JSON.stringify(other.plan.fights) === JSON.stringify(plan.fights)
        );
      }),
    ).toEqual([]);
  });

  // It is drawn after the layout, from a stream of its own: a change of the table moves no layout.
  // What a treasure is worth is of the table too, so only its place is compared.
  it('moves no template, join or mark', () => {
    const layout = ({ room, plan }: Dungeon): string =>
      JSON.stringify([
        { ...room, spawns: [], treasures: room.treasures.map(({ position }) => position) },
        { ...plan, fights: [] },
      ]);

    expect(
      failing(
        (dungeon) =>
          layout(generate(dungeon.plan.seed, { ...FILLED, fights: KIND.fights }, TEMPLATES)) ===
          layout(dungeon),
      ),
    ).toEqual([]);
  });

  it('is in the plain row too', () => {
    const row = generate(1, { ...FILLED, attempts: 1, stairs: { least: 32, most: 32 } }, TEMPLATES);

    expect(row.plan.fallback).toBe(true);
    expect(groups(row).map(({ spawns }) => names(spawns))).toEqual([
      'first',
      'second',
      'third+fourth',
      'last',
    ]);
  });
});

describe('which way one who stands in a dungeon faces', () => {
  /** Whether each spawn of each dungeon faces what `target` names, by eight directions. */
  const facesAll = (
    dungeons: readonly Dungeon[],
    target: (dungeon: Dungeon, placed: number, from: Position) => Position,
  ): number[] =>
    failing(
      (dungeon) =>
        groups(dungeon).every(({ placed, spawns }) =>
          spawns.every(
            ({ position, facing }) =>
              facing === towards(position, target(dungeon, placed, position)),
          ),
        ),
      dungeons,
    );

  const fireAt = (dungeon: Dungeon, placed: number, x: number, z: number): Position => {
    const corner = cornerOf(dungeon, placed);
    return { x: corner.x + x, y: corner.y + 2, z: corner.z + z };
  };

  it('is towards the doorway of the first join of its room, where its room has no fire', () => {
    expect(
      facesAll(DUNGEONS, ({ plan }, placed) => {
        const join = plan.joins.find(({ ends }) => ends.some((end) => end.placed === placed));
        if (!join) throw new Error('A room is joined');
        return join.at;
      }),
    ).toEqual([]);
  });

  const fire = { source: 'brazier', mount: 'none', towards: null, carriedBy: null } as const;
  const withFires = (lights: Template['lights']): Template[] =>
    TEMPLATES.map((each) =>
      [BIG.id, LONG.id, DEN.id].includes(each.id) ? { ...each, lights } : each,
    );

  it('is towards the nearest lit light of its room', () => {
    const two = withFires([
      { ...fire, position: { x: 1, y: 2, z: 1 }, lit: true },
      { ...fire, position: { x: 7, y: 2, z: 6 }, lit: true },
    ]);
    const nearest = (dungeon: Dungeon, placed: number, from: Position): Position => {
      const [a, b] = [fireAt(dungeon, placed, 1, 1), fireAt(dungeon, placed, 7, 6)];
      return flat(from, a) <= flat(from, b) ? a : b;
    };

    expect(facesAll(filled(two), nearest)).toEqual([]);
  });

  it('takes no notice of a light that is out', () => {
    const out = withFires([
      { ...fire, position: { x: 3, y: 2, z: 2.9 }, lit: false },
      { ...fire, position: { x: 7, y: 2, z: 1 }, lit: true },
    ]);

    expect(facesAll(filled(out), (dungeon, placed) => fireAt(dungeon, placed, 7, 1))).toEqual([]);
  });

  it('is one of eight directions', () => {
    // Some towards doorways, and some towards fires.
    const faced = [...DUNGEONS, ...filled(TEMPLATES.map(detailed))].flatMap(({ room }) =>
      room.spawns.map(({ facing }) => facing),
    );

    expect(faced.filter((facing) => facing % 45 !== 0 || facing < 0 || facing >= 360)).toEqual([]);
    expect(new Set(faced).size).toBeGreaterThan(3);
  });
});

describe('what a treasure is worth', () => {
  const WORTH: Readonly<Record<string, number>> = { 'side-one': 100, 'side-two': 250 };

  /** Each treasure of a dungeon: its worth, and who was put into its room. */
  function treasuresOf(dungeon: Dungeon): { worth: number; placed: number; guard: string }[] {
    const marks = dungeon.plan.marks.filter(({ mark }) => mark === 'treasure');
    const rooms = groups(dungeon);
    return dungeon.room.treasures.map(({ worth }, i) => {
      const placed = marks[i]?.placed ?? -1;
      const guard = names(rooms.find((room) => room.placed === placed)?.spawns ?? []);
      return { worth, placed, guard };
    });
  }

  /** Two marks in each side room. */
  const twice = TEMPLATES.map((each) =>
    each.id === DEN.id
      ? {
          ...each,
          marks: [
            ...each.marks,
            { mark: 'treasure', position: { x: 4, y: 0, z: 6 } },
          ] as Template['marks'],
        }
      : each,
  );
  const sided = (side: DungeonKind['fights']['side']): DungeonKind => ({
    ...FILLED,
    fights: { ...FILLED.fights, side },
  });

  it('is that of the row whose group stands in its room', () => {
    const all = DUNGEONS.flatMap(treasuresOf);

    expect(all.filter(({ worth, guard }) => worth !== WORTH[guard])).toEqual([]);
    expect(new Set(all.map(({ worth }) => worth))).toEqual(new Set([100, 250]));
  });

  it('is the same for every treasure of one room', () => {
    for (const dungeon of filled(twice)) {
      const all = treasuresOf(dungeon);

      expect(all.filter(({ worth, guard }) => worth !== WORTH[guard])).toEqual([]);
      expect(all.length).toBe(2 * new Set(all.map(({ placed }) => placed)).size);
    }
  });

  it('is that of its row where the row has nobody', () => {
    const empty = filled(TEMPLATES, sided([{ group: [], worth: 7 }]));

    expect(new Set(empty.flatMap(treasuresOf).map(({ worth }) => worth))).toEqual(new Set([7]));
    expect(empty.flatMap(treasuresOf).filter(({ guard }) => guard !== '')).toEqual([]);
  });

  it('is 0 where there are no rows', () => {
    const none = filled(TEMPLATES, sided([])).flatMap(treasuresOf);

    expect(new Set(none.map(({ worth }) => worth))).toEqual(new Set([0]));
  });

  // It is drawn with the group, by the same numbers of chance.
  it('moves no guard, and nothing else but itself', () => {
    const other = sided(FILLED.fights.side.map((row) => ({ ...row, worth: 9 })));
    const without = ({ room, plan }: Dungeon): string =>
      JSON.stringify([
        { ...room, treasures: room.treasures.map(({ position }) => position) },
        plan,
      ]);

    expect(
      failing(
        (dungeon) => without(generate(dungeon.plan.seed, other, TEMPLATES)) === without(dungeon),
      ),
    ).toEqual([]);
  });
});
