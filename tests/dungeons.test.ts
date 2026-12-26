// The dungeons that the real templates and kind give, over 1,000 seeds: as rooms and plans. Whether
// a body gets everywhere in them, by the real path query, is slice 14 of docs/milestones/m4.md.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { Room } from '@mastema/contracts';
import { type Dungeon, type DungeonPlan, generate } from '@mastema/dungeon-gen';
import { Ajv } from 'ajv';
import { describe, expect, it } from 'vitest';

import {
  CAMERAS,
  DUNGEONS,
  entry,
  LIGHT_SOURCES,
  PIECES,
  TEMPLATES,
} from '../apps/game/src/content';
import { boxesOf } from '../apps/game/src/world/pieces';
import { DOORWAY_RULES, loosePairs } from '../apps/game/test/room-rules';

const KIND = entry(DUNGEONS, 'catacombs');
const templates = Object.values(TEMPLATES);

const SEEDS = 1000;
/** The templates of section 4 of docs/milestones/m4-rooms.md that are built. */
const BUILT = [
  ...['crypt-entrance', 'crypt-hall', 'crypt-chamber', 'crypt-side', 'crypt-exit'],
  ...['ossuary', 'nave', 'chapel', 'collapse', 'vault'],
  ...['crypt-crossing', 'corridor-x', 'corridor-z', 'crypt-stair-x', 'crypt-stair-z'],
];
const started = Date.now();
const dungeons: readonly Dungeon[] = Array.from({ length: SEEDS }, (_, seed) =>
  generate(seed, KIND, templates),
);
const took = Date.now() - started;

const isRoom = new Ajv({ strict: true }).compile<Room>(
  JSON.parse(
    readFileSync(resolve(import.meta.dirname, '../contracts/schemas/room.schema.json'), 'utf8'),
  ) as object,
);

const count = (plan: DungeonPlan, ...parts: string[]): number =>
  plan.templates.filter(({ part }) => parts.includes(part)).length;
const loops = (plan: DungeonPlan): number => plan.joins.length - plan.templates.length + 1;

/** How many cells a plan spans along x and along z. */
function span({ templates: placed }: DungeonPlan): [number, number] {
  const ends = placed.map(({ template, cell }) => {
    const { cells } = entry(TEMPLATES, template);
    return [cell.x + cells.x, cell.z + cells.z] as const;
  });
  return [Math.max(...ends.map(([x]) => x)), Math.max(...ends.map(([, z]) => z))];
}

/** The doorways of the main path, in order, as the joins list them first. */
const pathJoins = (plan: DungeonPlan): DungeonPlan['joins'] =>
  plan.joins.slice(0, count(plan, 'entrance', 'main', 'exit', 'passage', 'stair') - 1);

/** How often the main path changes its heading from one doorway to the next. */
function turns(plan: DungeonPlan): number {
  const headings = pathJoins(plan).map(({ ends: [{ placed, socket }] }) => {
    const from = plan.templates[placed];
    return from ? entry(TEMPLATES, from.template).sockets[socket]?.side : undefined;
  });
  return headings.filter((heading, i) => i > 0 && heading !== headings[i - 1]).length;
}

/** How many rooms the shortest way from the entrance to the exit passes, both counted. */
function shortest(plan: DungeonPlan): number {
  const exit = plan.templates.findIndex(({ part }) => part === 'exit');
  const isRoomAt = (i: number): number =>
    ['entrance', 'main', 'side', 'exit'].includes(plan.templates[i]?.part ?? '') ? 1 : 0;
  const best = new Map([[0, 1]]);
  for (let grew = true; grew;) {
    grew = false;
    for (const { ends } of plan.joins) {
      for (const [a, b] of [ends, [ends[1], ends[0]]] as const) {
        const here = best.get(a.placed);
        if (here === undefined) continue;
        const there = here + isRoomAt(b.placed);
        if (there < (best.get(b.placed) ?? Infinity)) {
          best.set(b.placed, there);
          grew = true;
        }
      }
    }
  }
  return best.get(exit) ?? NaN;
}

/** How often each value comes, smallest first: `2: 517, 3: 483`. */
function tally(values: readonly number[]): string {
  const seen = new Map<number, number>();
  for (const value of values) seen.set(value, (seen.get(value) ?? 0) + 1);
  return [...seen]
    .sort(([a], [b]) => a - b)
    .map(([value, times]) => `${String(value)}: ${String(times)}`)
    .join(', ');
}

const spread = (values: readonly number[]): string => {
  const sorted = [...values].sort((a, b) => a - b);
  return `${String(sorted[0])} / ${String(sorted[Math.floor(sorted.length / 2)])} / ${String(sorted.at(-1))}`;
};

const { eye, lookAhead } = entry(CAMERAS, 'standard');
/**
 * How far something hides the floor behind it along x and z, for each metre that it stands above
 * that floor: the line from a point of the floor to the eye, with the camera as far ahead as it
 * looks.
 */
const HIDDEN = { x: (eye.x + lookAhead) / eye.y, z: (eye.z + lookAhead) / eye.y };

/** Whether some template of a plan lies higher than one that the camera would have it hide. */
function hidesSomething({ templates: placed }: DungeonPlan): boolean {
  const cells = placed.flatMap(({ template, cell, storey }, of) => {
    const { cells: size, rise } = entry(TEMPLATES, template);
    return Array.from({ length: size.x * size.z }, (_, i) => ({
      of,
      x: cell.x + (i % size.x),
      z: cell.z + Math.floor(i / size.x),
      low: storey,
      high: storey + rise,
    }));
  });
  return cells.some((under) =>
    cells.some((over) => {
      const up = over.high - under.low;
      const height = up * KIND.storey + KIND.hides.lowWall;
      const [i, j] = [over.x - under.x, over.z - under.z];
      return (
        over.of !== under.of &&
        up > 0 &&
        i >= 0 &&
        j >= 0 &&
        i <= Math.ceil((height * HIDDEN.x) / KIND.cell) &&
        j <= Math.ceil((height * HIDDEN.z) / KIND.cell)
      );
    }),
  );
}

/** Whether the exit can be got to from the entrance without passing the room before it. */
function goesRound({ templates: placed, joins, beforeExit }: DungeonPlan): boolean {
  const seen = new Set([0]);
  for (const from of seen) {
    for (const {
      ends: [a, b],
    } of joins) {
      const to = a.placed === from ? b.placed : b.placed === from ? a.placed : beforeExit;
      if (to !== beforeExit) seen.add(to);
    }
  }
  return seen.has(placed.findIndex(({ part }) => part === 'exit'));
}

const plans = dungeons.map(({ plan }) => plan);
/** In how many dungeons each template lies. */
const uses = (id: string): number =>
  plans.filter(({ templates: placed }) => placed.some(({ template }) => template === id)).length;
const lost = plans.map((plan) => count(plan, 'entrance', 'main', 'exit') - shortest(plan));

process.stdout.write(
  [
    `dungeons of seeds 0 to ${String(SEEDS - 1)}: ${String(took)} ms`,
    `  most attempts for a seed: ${String(Math.max(...plans.map(({ attempt }) => attempt)) + 1)}`,
    `  attempt that held (from 0): ${tally(plans.map(({ attempt }) => attempt))}`,
    `  rooms: ${tally(plans.map((plan) => count(plan, 'entrance', 'main', 'side', 'exit')))}`,
    `  side rooms: ${tally(plans.map((plan) => count(plan, 'side')))}`,
    `  stairs: ${tally(plans.map((plan) => count(plan, 'stair')))}`,
    `  storeys used: ${tally(plans.map(({ templates: placed }) => Math.max(...placed.map(({ storey }) => storey)) + 1))}`,
    `  loops: ${tally(plans.map(loops))}`,
    `  cells of loop passages: ${tally(plans.map((plan) => count(plan, 'loop')))}`,
    `  templates placed (least / median / most): ${spread(plans.map(({ templates: placed }) => placed.length))}`,
    `  dungeons that use each template: ${templates.map(({ id }) => `${id} ${String(uses(id))}`).join(', ')}`,
    `  turns of the main path: ${tally(plans.map(turns))}`,
    `  span along x, m (least / median / most): ${spread(plans.map((plan) => span(plan)[0] * KIND.cell))}`,
    `  span along z, m (least / median / most): ${spread(plans.map((plan) => span(plan)[1] * KIND.cell))}`,
    `  boxes (least / median / most): ${spread(dungeons.map(({ room }) => room.boxes.length))}`,
    `  main rooms that a loop lets one pass by: ${tally(lost)}`,
    `  seeds with a way round the room before the exit: ${String(plans.filter(goesRound).length)}`,
    `  seeds with a higher template that could hide a lower one: ${String(plans.filter(hidesSomething).length)}`,
    '',
  ].join('\n'),
);

/** The seeds that a check fails for. */
const failing = (check: (dungeon: Dungeon) => boolean): number[] =>
  dungeons.filter((dungeon) => !check(dungeon)).map(({ plan }) => plan.seed);

describe('the dungeons of the catacombs', () => {
  // The templates and the kind are content, and the generator has pins of its own.
  it('are those that are written down here, to the last number', () => {
    const hash = createHash('sha256');
    for (const dungeon of dungeons) hash.update(JSON.stringify(dungeon));

    expect(
      hash.digest('hex').slice(0, 16),
      'Other dungeons from the same seeds. Where packages/dungeon-gen/test/generate.test.ts ' +
        'passes, a template or the kind changed: record this digest again. Where it fails too, ' +
        'the generator changed: raise GENERATOR_VERSION first.',
    ).toBe('268ac1f9ce2eebcf');
  });

  // Any attempt may fail for a seed, so the row is what a kind stands on. More stairs than there
  // are ways between rooms: no attempt holds.
  it.each(Object.values(DUNGEONS))('of $id can be laid out as a row', (kind) => {
    const hard = { ...kind, attempts: 1, stairs: { least: 32, most: 32 } };
    const { room, plan } = generate(1, hard, templates);

    expect(plan.fallback).toBe(true);
    expect(isRoom(room)).toBe(true);
  });

  it(`need no fallback for any of ${String(SEEDS)} seeds`, () => {
    expect(failing(({ plan }) => !plan.fallback)).toEqual([]);
  });

  // The schema also bounds every coordinate to 100 m.
  it('are rooms by the schema, with nobody in them', () => {
    expect(failing(({ room }) => isRoom(room) && room.spawns.length === 0)).toEqual([]);
  });

  // Slice 20 puts the brute there.
  it('lead to the exit only through the room before it', () => {
    expect(failing(({ plan }) => !goesRound(plan))).toEqual([]);
    expect(failing(({ plan }) => plan.templates[plan.beforeExit]?.part === 'main')).toEqual([]);
  });

  // Decision L of docs/milestones/m4.md.
  it('have nothing higher where the camera would have it hide what lies lower', () => {
    expect(eye.x).toBeGreaterThan(0);
    expect(eye.z).toBeGreaterThan(0);
    expect(failing(({ plan }) => !hidesSomething(plan))).toEqual([]);
  });

  it('are made with numbers that cover what the camera hides', () => {
    for (const axis of ['x', 'z'] as const) {
      expect(KIND.hides[axis], axis).toBeGreaterThanOrEqual(HIDDEN[axis]);
      expect(KIND.hides[axis], axis).toBeLessThan(HIDDEN[axis] + 0.02);
    }
  });

  it('have no two templates on one cell', () => {
    expect(
      failing(({ plan }) => {
        const cells = plan.templates.flatMap(({ template, cell }) => {
          const { cells: size } = entry(TEMPLATES, template);
          return Array.from({ length: size.x * size.z }, (_, i) =>
            [cell.x + (i % size.x), cell.z + Math.floor(i / size.x)].join(),
          );
        });
        return new Set(cells).size === cells.length;
      }),
    ).toEqual([]);
  });

  it('have 8 to 10 rooms, a stair, two side rooms with treasure and a loop', () => {
    expect(
      failing(({ plan }) => {
        const rooms = count(plan, 'entrance', 'main', 'side', 'exit');
        const treasures = plan.marks.filter(({ mark }) => mark === 'treasure').length;
        return (
          rooms >= 8 &&
          rooms <= 10 &&
          count(plan, 'stair') >= 1 &&
          treasures >= 2 &&
          loops(plan) >= 1
        );
      }),
    ).toEqual([]);
  });

  // Sight would slip along a plane that two boxes only share, and a body into a slit: also where the
  // plugs of two templates, or a plug and a wall, stand side by side.
  it('have boxes that overlap by 5 cm or more where they meet, and stand clear otherwise', () => {
    const found = dungeons
      .slice(0, 50)
      .flatMap(({ room, plan }) =>
        loosePairs(boxesOf(room, PIECES)).length > 0 ? [plan.seed] : [],
      );

    expect(found).toEqual([]);
  });

  // The torch of the player is the eighth that casts (render/shadow-budget.ts). Slice 20 of
  // docs/milestones/m4.md counts what is within sight instead.
  it('have 7 lit lights that cast at the most', () => {
    const casters = dungeons.map(
      ({ room }) =>
        room.lights.filter(({ lit, source }) => lit && entry(LIGHT_SOURCES, source).castsShadows)
          .length,
    );

    expect(Math.max(...casters)).toBeLessThanOrEqual(7);
    expect(Math.min(...casters)).toBeGreaterThanOrEqual(1);
  });

  // A door goes by the doorway of its join, in the full wall 0.1 m beside the border.
  it('have a doorway for every join and an area for every template', () => {
    expect(
      failing(
        ({ room, plan }) =>
          room.areas.length === plan.templates.length &&
          room.doorways.length === plan.joins.length &&
          room.doorways.every(({ centre, between }, i) => {
            const join = plan.joins[i];
            return (
              join !== undefined &&
              between.join() === join.ends.map(({ placed }) => placed).join() &&
              Math.abs(centre.x - join.at.x) <= 0.1 + 1e-9 &&
              Math.abs(centre.z - join.at.z) <= 0.1 + 1e-9
            );
          }),
      ),
    ).toEqual([]);
  });

  // The exit is reached through a door, and so is every side room with its treasure.
  it('have a shut door in every doorway into a side room or the exit room, and none elsewhere', () => {
    const doors: number[] = [];
    expect(
      failing(({ room, plan }) => {
        const holds = plan.joins.map(({ ends }) =>
          ends.some(({ placed }) => ['side', 'exit'].includes(plan.templates[placed]?.part ?? '')),
        );
        doors.push(holds.filter(Boolean).length);
        return room.doorways.every(({ door }, i) => door === (holds[i] ? 'shut' : 'none'));
      }),
    ).toEqual([]);
    // One for each of the 2 to 3 side rooms and one for the exit, and more where loops come in.
    expect(Math.min(...doors)).toBe(3);
    expect(Math.max(...doors)).toBeLessThanOrEqual(8);
  });

  // Which doorways have a door is for the kind. Each is asked as if it had one.
  it.each(Object.entries(DOORWAY_RULES))('hold that %s', (_, rule) => {
    const broken = dungeons.flatMap(({ room, plan }) => {
      const doorways = room.doorways.map((doorway) => ({ ...doorway, door: 'shut' as const }));
      const [first] = rule(
        { ...room, doorways },
        plan.marks.map(({ position }) => position),
      );
      return first === undefined ? [] : [`seed ${String(plan.seed)}: ${first}`];
    });

    expect(broken).toEqual([]);
  });

  it.each(BUILT)('use the template %s in some of them', (id) => {
    expect(uses(id)).toBeGreaterThan(0);
  });

  it('do not all look alike', () => {
    const shapes = plans.map(({ templates: placed }) => JSON.stringify(placed));
    const used = new Set(plans.flatMap(({ templates: placed }) => placed.map((p) => p.template)));
    const values = (pick: (plan: DungeonPlan) => number): number[] =>
      [...new Set(plans.map(pick))].sort((a, b) => a - b);

    expect(new Set(shapes).size).toBe(SEEDS);
    expect(used.size).toBe(templates.length);
    expect(values((plan) => count(plan, 'stair'))).toEqual([1, 2, 3]);
    expect(values((plan) => count(plan, 'side'))).toEqual([2, 3]);
    expect(values(loops)).toEqual([1, 2]);
    expect(values(turns).length).toBeGreaterThan(4);
    // Some go down from the entrance, some up, and some both ways.
    const ends = plans.map(({ templates: placed }) => {
      const height = (part: string): number => placed.find((p) => p.part === part)?.storey ?? NaN;
      return Math.sign(height('exit') - height('entrance'));
    });
    expect(new Set(ends)).toEqual(new Set([-1, 0, 1]));
  });
});
