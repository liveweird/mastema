// The dungeons that the real templates and kind give, over 1,000 seeds: as rooms and plans. Whether
// a body gets everywhere in them, by the real path query, is slice 14 of docs/milestones/m4.md.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { Room } from '@mastema/contracts';
import { type Dungeon, type DungeonPlan, generate } from '@mastema/dungeon-gen';
import { createSim, handOf, soundDistance } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { Ajv } from 'ajv';
import { describe, expect, it } from 'vitest';

import {
  BURNABLES,
  CHARACTERS,
  CONTENT,
  DUNGEONS,
  entry,
  ITEMS,
  LIGHT_SOURCES,
  PERSONALITIES,
  PIECES,
  SENSES_RULES,
  SKILLS,
  TEMPLATES,
} from '../apps/game/src/content';
import { rulesOf, setupOf } from '../apps/game/src/duel';
import { boxesOf } from '../apps/game/src/world/pieces';
import {
  crowded,
  litOf,
  MOST_CASTERS,
  shiningThrough,
  sights,
} from '../apps/game/test/light-rules';
import { clearOfThings, DOORWAY_RULES, loosePairs } from '../apps/game/test/room-rules';

const KIND = entry(DUNGEONS, 'catacombs');
const templates = Object.values(TEMPLATES);

const SEEDS = 1000;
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
function tally(values: readonly (number | string)[]): string {
  const seen = new Map<number | string, number>();
  for (const value of values) seen.set(value, (seen.get(value) ?? 0) + 1);
  return [...seen]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([value, times]) => `${String(value)}: ${String(times)}`)
    .join(', ');
}

const spread = (values: readonly number[]): string => {
  const sorted = [...values].sort((a, b) => a - b);
  return `${String(sorted[0])} / ${String(sorted[Math.floor(sorted.length / 2)])} / ${String(sorted.at(-1))}`;
};

/** A cell that a template of a plan takes, on one of its storeys. */
interface Taken {
  /** The place of the template in the plan. */
  readonly of: number;
  readonly kind: string;
  readonly x: number;
  readonly z: number;
  readonly storey: number;
}

const cellsOf = ({ templates: placed }: DungeonPlan): Taken[] =>
  placed.flatMap(({ template, cell, storey }, of) => {
    const { cells: size, rise, kind } = entry(TEMPLATES, template);
    return Array.from({ length: size.x * size.z * (rise + 1) }, (_, i) => ({
      of,
      kind,
      x: cell.x + (i % size.x),
      z: cell.z + (Math.floor(i / size.x) % size.z),
      storey: storey + Math.floor(i / (size.x * size.z)),
    }));
  });

/** Which kinds of template lie over which in a plan, as `room over stair`. */
function over(plan: DungeonPlan): Set<string> {
  const cells = cellsOf(plan);
  return new Set(
    cells.flatMap((low) =>
      cells
        .filter((high) => high.x === low.x && high.z === low.z && high.storey > low.storey)
        // A stair has two storeys of its own: that is not one over another.
        .filter((high) => high.of !== low.of)
        .map((high) => `${high.kind} over ${low.kind}`),
    ),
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

/** The places in the joins of the doorways that have a web. */
const websOf = ({ doorways }: Room): number[] =>
  doorways.flatMap(({ door }, i) => (door === 'web' ? [i] : []));

const partsAt = ({ templates: placed, joins }: DungeonPlan, join: number): string[] =>
  (joins[join]?.ends ?? []).map(({ placed: at }) => placed[at]?.part ?? '');

/**
 * The places in the joins of the way of each loop. The joins that hold everything once come first; a
 * loop goes on to newer passages and ends where it comes back to an older template.
 */
function loopsOf(plan: DungeonPlan): number[][] {
  const tree = plan.templates.filter(({ part }) => part !== 'loop').length - 1;
  const ways: number[][] = [[]];
  plan.joins.slice(tree).forEach(({ ends: [a, b] }, i) => {
    ways.at(-1)?.push(tree + i);
    if (b.placed < a.placed) ways.push([]);
  });
  return ways.slice(0, -1);
}

/** What lies in a room from the start: its finds but those that guards hold. */
const lying = ({ finds }: Room): Room['finds'] => finds.filter(({ heldBy }) => heldBy === null);
const held = ({ finds }: Room): Room['finds'] => finds.filter(({ heldBy }) => heldBy !== null);

/** The items of a slot among these finds. */
function ofSlot(finds: Room['finds'], slot: string): string[] {
  return finds.flatMap(({ item }) => (entry(ITEMS, item).slot === slot ? [item] : []));
}
/** How many of a slot guards hold, in each dungeon, with their mean. */
function heldTally(slot: string): string {
  const counts = dungeons.map(({ room }) => ofSlot(held(room), slot).length);
  const mean = counts.reduce((sum, each) => sum + each, 0) / counts.length;
  return `${tally(counts)} (mean ${mean.toFixed(2)})`;
}

const isCobweb = ({ piece }: Room['pieces'][number]): boolean => piece.startsWith('cobweb-');
const cobwebs = ({ pieces }: Room): Room['pieces'] => pieces.filter(isCobweb);
const shafts = ({ lights }: Room): Room['lights'] =>
  lights.filter(({ source }) => source === 'shaft');

const pyres = ({ lights }: Room): Room['lights'] =>
  lights.filter(({ source }) => source === 'pyre');

/** The torches of those who begin with one in the hand. */
const torches = ({ lights }: Room): Room['lights'] =>
  lights.filter(({ carriedBy }) => carriedBy !== null);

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
    `  potions: ${tally(dungeons.map(({ room }) => ofSlot(lying(room), 'potion').length))}`,
    `  elixirs: ${tally(dungeons.map(({ room }) => ofSlot(lying(room), 'elixir').length))}`,
    `  potions that guards hold: ${heldTally('potion')}`,
    `  elixirs that guards hold: ${heldTally('elixir')}`,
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
    `  seeds with a template over another: ${String(plans.filter((plan) => over(plan).size > 0).length)}`,
    `  seeds with each kind over each: ${tally(plans.flatMap((plan) => [...over(plan)]))}`,
    `  cobwebs: ${tally(dungeons.map(({ room }) => cobwebs(room).length))}`,
    `  webs across ways: ${tally(dungeons.map(({ room }) => websOf(room).length))}`,
    `  webs over things: ${tally(dungeons.map(({ room }) => room.webs.length))}`,
    `  webs over things in all: ${String(dungeons.reduce((all, { room }) => all + room.webs.length, 0))}, of them over lights: ${String(dungeons.reduce((all, { room }) => all + room.webs.filter(({ over }) => over === 'light').length, 0))}`,
    `  seeds with a web: ${String(dungeons.filter(({ room }) => websOf(room).length > 0).length)}`,
    `  loops with no doorway for a web, by the parts that they join: ${tally(
      dungeons.flatMap(({ room, plan }) =>
        loopsOf(plan)
          .filter((way) => !way.some((join) => websOf(room).includes(join)))
          .map((way) =>
            [partsAt(plan, way[0] ?? 0)[0], partsAt(plan, way.at(-1) ?? 0)[1], way.length - 1].join(
              ' ',
            ),
          ),
      ),
    )}`,
    `  shafts: ${tally(dungeons.map(({ room }) => shafts(room).length))}`,
    `  pyres: ${tally(dungeons.map(({ room }) => pyres(room).length))}`,
    `  bearers: ${tally(dungeons.map(({ room }) => torches(room).length))}`,
    `  rooms that begin with someone: ${tally(plans.map(({ fights }) => fights.length))}`,
    `  enemies: ${tally(dungeons.map(({ room }) => room.spawns.length))}`,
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
    ).toBe('19915a1e2922983d');
  });

  // What lies on the floor is drawn from a stream of its own (section 1.5 of
  // docs/milestones/m7.md): where the rooms lie and who stands in them is as it was without it. This
  // digest holds through every change of what a room holds. It was taken again when a post of the
  // chapel moved.
  it('keep their rooms, doorways and foes of 200 seeds', () => {
    const hash = createHash('sha256');
    for (const { room, plan } of dungeons.slice(0, 200)) {
      const { templates: placed, joins, fights } = plan;
      hash.update(JSON.stringify([placed, joins, fights, room.spawns]));
    }

    expect(hash.digest('hex').slice(0, 16)).toBe('d4da8f5c66e6524a');
  });

  // The first row of the finds is drawn as it was before there were others (section 4a of
  // docs/milestones/m7.md). This digest was taken before there were elixirs.
  it(`keep their potions where they lay, for ${String(SEEDS)} seeds`, () => {
    const hash = createHash('sha256');
    for (const { room } of dungeons) {
      const potions = lying(room).filter(({ item }) => item === 'healing-potion');
      hash.update(JSON.stringify(potions.map(({ item, position }) => [item, position])));
    }

    expect(hash.digest('hex').slice(0, 16)).toBe('d3a231ab43f3df8e');
  });

  // The same for the second row. This digest was taken before guards carried anything (section 4b of
  // docs/milestones/m7.md).
  it(`keep their elixirs where they lay, for ${String(SEEDS)} seeds`, () => {
    const hash = createHash('sha256');
    for (const { room } of dungeons) {
      const elixirs = lying(room).filter(({ item }) => entry(ITEMS, item).slot === 'elixir');
      hash.update(JSON.stringify(elixirs.map(({ item, position }) => [item, position])));
    }

    expect(hash.digest('hex').slice(0, 16)).toBe('8cdbb6f92a174e30');
  });

  // The third row is one axe (section 4f of docs/milestones/m7.md). That no two finds share a mark is
  // asked below.
  it(`have one axe where they have a side room, for ${String(SEEDS)} seeds`, () => {
    expect(
      failing(
        ({ room, plan }) =>
          ofSlot(lying(room), 'weapon').join() === (count(plan, 'side') > 0 ? 'axe' : ''),
      ),
    ).toEqual([]);
  });

  it(`keep their axes where they lay, for ${String(SEEDS)} seeds`, () => {
    const hash = createHash('sha256');
    for (const { room } of dungeons) {
      const axes = lying(room).filter(({ item }) => item === 'axe');
      hash.update(JSON.stringify(axes.map(({ item, position }) => [item, position])));
    }

    expect(hash.digest('hex').slice(0, 16)).toBe('938df15363fecbe5');
  });

  // Step 11 of docs/milestones/m8.md. The first hall is the first main room but the exit's.
  it(`give one or two goblin skirmishers a lit torch, none in the first hall, for ${String(SEEDS)} seeds`, () => {
    const counts = new Set<number>();
    const wrong = failing(({ room, plan }) => {
      const first = plan.templates.findIndex(
        ({ part }, placed) => part === 'main' && placed !== plan.beforeExit,
      );
      const inFirst = plan.fights.find(({ placed }) => placed === first)?.spawns ?? [];
      const held = torches(room);
      counts.add(held.length);
      return (
        new Set(held.map(({ carriedBy }) => carriedBy)).size === held.length &&
        // They are the last of the room's lights.
        held.every((torch, i) => torch === room.lights.at(i - held.length)) &&
        held.every(({ source, lit, mount, carriedBy, position }) => {
          const bearer = room.spawns[carriedBy ?? -1];
          return (
            source === 'torch' &&
            lit &&
            mount === 'hand' &&
            bearer?.character === 'goblin-skirmisher' &&
            !inFirst.includes(carriedBy ?? -1) &&
            position.x === bearer.position.x &&
            position.y === bearer.position.y + 1.5 &&
            position.z === bearer.position.z
          );
        })
      );
    });

    expect(wrong).toEqual([]);
    expect([...counts].sort()).toEqual([1, 2]);
  });

  // They are drawn from a stream of their own: without them every dungeon is the same but for them.
  it(`move nothing else by their bearers, for ${String(SEEDS)} seeds`, () => {
    const nobody = { ...KIND, bearers: { ...KIND.bearers, count: { least: 0, most: 0 } } };

    expect(
      failing(({ room, plan }) => {
        const bare = generate(plan.seed, nobody, templates);
        return (
          JSON.stringify(bare.plan) === JSON.stringify(plan) &&
          JSON.stringify(bare.room) ===
            JSON.stringify({
              ...room,
              lights: room.lights.filter(({ carriedBy }) => carriedBy === null),
            })
        );
      }),
    ).toEqual([]);
  });

  it(`keep their bearers, for ${String(SEEDS)} seeds`, () => {
    const hash = createHash('sha256');
    for (const { room } of dungeons) {
      hash.update(JSON.stringify(torches(room).map(({ carriedBy }) => carriedBy)));
    }

    expect(hash.digest('hex').slice(0, 16)).toBe('f06b81ed7108892c');
  });

  // The fourth row, drawn from a stream of its own (docs/adr/0010-the-generator.md).
  it(`have one or two flasks of oil where they have a side room, each in one of its own, for ${String(SEEDS)} seeds`, () => {
    const counts = new Set<number>();
    const wrong = failing(({ room, plan }) => {
      const flasks = lying(room).filter(({ item }) => item === 'oil-flask');
      // Which mark each lies on, and so which room.
      const rooms = flasks.map(
        ({ position }) =>
          plan.marks.find((each) => each.mark === 'find' && each.position === position)?.placed,
      );
      if (count(plan, 'side') === 0) return flasks.length === 0;
      counts.add(flasks.length);
      return (
        flasks.length >= 1 &&
        flasks.length <= 2 &&
        new Set(rooms).size === flasks.length &&
        rooms.every((placed) => plan.templates[placed ?? -1]?.part === 'side') &&
        held(room).every(({ item }) => item !== 'oil-flask')
      );
    });

    expect(wrong).toEqual([]);
    expect([...counts].sort()).toEqual([1, 2]);
  });

  it('have one or two elixirs, two of them different, and no two finds on one mark', () => {
    expect(
      failing(({ room }) => {
        const elixirs = ofSlot(lying(room), 'elixir');
        const spots = new Set(lying(room).map(({ position }) => JSON.stringify(position)));
        return (
          elixirs.length >= 1 &&
          elixirs.length <= 2 &&
          new Set(elixirs).size === elixirs.length &&
          spots.size === lying(room).length
        );
      }),
    ).toEqual([]);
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

  // They are drawn and no more: no way, sight or shadow goes by them.
  it(`have cobwebs that add no box, for ${String(SEEDS)} seeds`, () => {
    expect(dungeons.some(({ room }) => cobwebs(room).length > 0)).toBe(true);
    expect(
      failing(({ room }) => {
        const without = { ...room, pieces: room.pieces.filter((piece) => !isCobweb(piece)) };
        return (
          JSON.stringify(boxesOf(room, PIECES, BURNABLES)) ===
          JSON.stringify(boxesOf(without, PIECES, BURNABLES))
        );
      }),
    ).toEqual([]);
  });

  // The schema also bounds every coordinate to 100 m.
  it('are rooms by the schema', () => {
    expect(failing(({ room }) => isRoom(room))).toEqual([]);
  });

  // The brute stands there.
  it('lead to the exit only through the room before it', () => {
    expect(failing(({ plan }) => !goesRound(plan))).toEqual([]);
    expect(failing(({ plan }) => plan.templates[plan.beforeExit]?.part === 'main')).toEqual([]);
  });

  it('lay a template over another for more than 100 of the seeds', () => {
    expect(plans.filter((plan) => over(plan).size > 0).length).toBeGreaterThan(100);
  });

  it('have no two templates on one cell of a storey', () => {
    expect(
      failing(({ plan }) => {
        const cells = cellsOf(plan).map(({ x, z, storey }) => [x, z, storey].join());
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
        loosePairs(boxesOf(room, PIECES, BURNABLES)).length > 0 ? [plan.seed] : [],
      );

    expect(found).toEqual([]);
  });

  // So that wherever he stands, and whatever he sees, there are shadows enough for all that burns.
  it('have 7 lit casters in a whole dungeon at the most, and one shaft of daylight', () => {
    for (const { room, plan } of dungeons) {
      // Those that stand: one in a hand takes a shadow by how near it is.
      const lit = room.lights.filter(
        ({ source, lit, carriedBy }) =>
          lit && carriedBy === null && entry(LIGHT_SOURCES, source).castsShadows,
      );

      expect(lit.length, `seed ${String(plan.seed)}`).toBeLessThanOrEqual(MOST_CASTERS);
      expect(shafts(room).length, `seed ${String(plan.seed)}`).toBeLessThanOrEqual(1);
    }
    expect(dungeons.some(({ room }) => shafts(room).length === 1)).toBe(true);
  });

  // The row of the fallback, and a few others, have no hall that takes one.
  it('have a pyre or two in place of a brazier, but for a few', () => {
    const none = failing(({ room }) => pyres(room).length > 0);

    expect(Math.max(...dungeons.map(({ room }) => pyres(room).length))).toBe(2);
    expect(none.length).toBeLessThan(SEEDS / 50);
  });

  // The torch of the player is the eighth that casts (render/shadow-budget.ts). What he lights
  // himself can pass the 7: that is only printed.
  it('have 7 lit casters within sight of any place at the most', () => {
    const most = dungeons.map(({ room, plan }) => {
      const seen = sights(
        room,
        plan.marks.map(({ position }) => position),
      );
      return {
        seed: plan.seed,
        crowded: crowded(room, seen),
        lit: Math.max(...seen.map((place) => litOf(room, place).length)),
        // A bearer where he begins, with the player's torch in the eighth shadow.
        ninth: seen.some(
          (place) =>
            litOf(room, place).length +
              place.casters.filter((i) => room.lights[i]?.carriedBy !== null).length >
            MOST_CASTERS,
        ),
        all: Math.max(...seen.map(({ casters }) => casters.length)),
      };
    });
    const over = most.filter(({ all }) => all > MOST_CASTERS).length;
    process.stdout.write(
      `most lit casters within sight of a place: ${tally(most.map(({ lit }) => lit))}\n` +
        `most casters, lit or not: ${tally(most.map(({ all }) => all))}` +
        ` (${String(over)} seeds over ${String(MOST_CASTERS)})\n`,
    );
    // With the bearers' torches more cast in some places than there are shadows beside the
    // player's: the farthest goes without.
    process.stdout.write(
      `seeds with a place that sees more than ${String(MOST_CASTERS)} lit casters, bearers' torches counted: ` +
        `${String(most.filter(({ ninth }) => ninth).length)}\n`,
    );

    expect(most.filter((dungeon) => dungeon.crowded.length > 0)).toEqual([]);
    expect(Math.min(...most.map(({ lit }) => lit))).toBeGreaterThanOrEqual(1);
  });

  // The picture cannot shade such a light: behind a wall it would look lit and count as dark.
  // Of 200 seeds: it looks at thousands of points around each light, and 1,000 take too long.
  it('have no light without a shadow that a box hides', () => {
    const found = dungeons
      .slice(0, 200)
      .flatMap(({ room, plan }) =>
        shiningThrough(room).map((light) => `seed ${String(plan.seed)}: ${light}`),
      );

    expect(found).toEqual([]);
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

  // A hall, the exit and every side room with its treasure are each behind a door.
  it('have a shut door in every doorway into a hall, a side room or the exit room, and no door elsewhere', () => {
    const doors: number[] = [];
    expect(
      failing(({ room, plan }) => {
        const holds = plan.joins.map(({ ends }) =>
          ends.some(({ placed }) =>
            ['main', 'side', 'exit'].includes(plan.templates[placed]?.part ?? ''),
          ),
        );
        doors.push(holds.filter(Boolean).length);
        return room.doorways.every(({ door }, i) =>
          holds[i] ? door === 'shut' : door === 'none' || door === 'web',
        );
      }),
    ).toEqual([]);
    process.stdout.write(`doors of a dungeon (least / median / most): ${spread(doors)}\n`);
    expect(Math.min(...doors)).toBe(11);
    expect(Math.max(...doors)).toBeLessThanOrEqual(18);
  });

  it('have every web on a doorway of a loop without a door, and none at the entrance or a stair', () => {
    expect(
      failing(({ room, plan }) => {
        const loopWays = loopsOf(plan).flat();
        return websOf(room).every((join) => {
          const parts = partsAt(plan, join);
          return (
            loopWays.includes(join) &&
            parts.every((part) => !['main', 'side', 'exit', 'entrance', 'stair'].includes(part))
          );
        });
      }),
    ).toEqual([]);
  });

  it('have one web on each loop that has a doorway for it, and no more', () => {
    expect(
      failing(({ room, plan }) => {
        const webs = websOf(room);
        return loopsOf(plan).every((way) => {
          const open = way.filter((join) =>
            partsAt(plan, join).every((part) => part === 'passage' || part === 'loop'),
          );
          return way.filter((join) => webs.includes(join)).length === Math.min(1, open.length);
        });
      }),
    ).toEqual([]);
  });

  // Who does not want to cut one can go round.
  it('have every room to be got to from the entrance with every web taken for a wall', () => {
    expect(
      failing(({ room, plan }) => {
        const webs = new Set(websOf(room));
        const seen = new Set([0]);
        for (const here of seen) {
          plan.joins.forEach(({ ends: [a, b] }, i) => {
            if (webs.has(i)) return;
            if (a.placed === here) seen.add(b.placed);
            if (b.placed === here) seen.add(a.placed);
          });
        }
        return seen.size === plan.templates.length;
      }),
    ).toEqual([]);
  });

  it('have a web in 70 of 100 of them or more', () => {
    const webbed = dungeons.filter(({ room }) => websOf(room).length > 0).length;

    expect(webbed / SEEDS).toBeGreaterThan(0.7);
  });

  it('have webs over things in side rooms alone, over lights that are dark and can be lit', () => {
    expect(
      failing(({ room, plan }) => {
        const sides = plan.templates.flatMap(({ part }, placed) =>
          part === 'side' ? [placed] : [],
        );
        const treasures = plan.marks.filter(({ mark }) => mark === 'treasure');
        return room.webs.every(({ over, thing }) => {
          if (over === 'treasure') return sides.includes(treasures[thing]?.placed ?? -1);
          const light = room.lights[thing];
          if (!light || light.lit || light.carriedBy !== null) return false;
          const { x, y, z } = light.position;
          return (
            entry(LIGHT_SOURCES, light.source).kindle !== null &&
            sides.some((placed) => {
              const area = room.areas[placed];
              return (
                area !== undefined &&
                Math.abs(x - area.centre.x) <= area.size.x / 2 &&
                Math.abs(y - area.centre.y) <= area.size.y / 2 &&
                Math.abs(z - area.centre.z) <= area.size.z / 2
              );
            })
          );
        });
      }),
    ).toEqual([]);
    expect(dungeons.some(({ room }) => room.webs.some(({ over }) => over === 'light'))).toBe(true);
    expect(dungeons.some(({ room }) => room.webs.some(({ over }) => over === 'treasure'))).toBe(
      true,
    );
  });

  it('hang the same webs for the same seed', () => {
    for (const { room, plan } of dungeons.slice(0, 50)) {
      expect(websOf(generate(plan.seed, KIND, templates).room)).toEqual(websOf(room));
    }
  });

  it('have a treasure in every side room, on its mark, and no other', () => {
    expect(
      failing(({ room, plan }) => {
        const marks = plan.marks.filter(({ mark }) => mark === 'treasure');
        const held = marks.map(({ placed }) => placed);
        const sides = plan.templates.flatMap(({ part }, placed) =>
          part === 'side' ? [placed] : [],
        );
        return (
          held.join() === sides.join() &&
          room.treasures.length === marks.length &&
          room.treasures.every(
            ({ position }, i) => JSON.stringify(position) === JSON.stringify(marks[i]?.position),
          )
        );
      }),
    ).toEqual([]);
  });

  it(`give an orc's treasure a worth of 250 and a goblin's 100, for ${String(SEEDS)} seeds`, () => {
    const WORTH: Readonly<Record<string, number>> = {
      'orc-warrior': 250,
      'goblin-skirmisher': 100,
    };
    const guards = new Set<string>();

    expect(
      failing(({ room, plan }) => {
        const marks = plan.marks.filter(({ mark }) => mark === 'treasure');
        return room.treasures.every(({ worth }, i) => {
          const fight = plan.fights.find(({ placed }) => placed === marks[i]?.placed);
          const guard = (fight?.spawns ?? []).map((at) => room.spawns[at]?.character).join('+');
          guards.add(guard);
          return worth === WORTH[guard];
        });
      }),
    ).toEqual([]);
    expect([...guards].sort()).toEqual(Object.keys(WORTH).sort());
  });

  // That he finds a way to the mark, the proof asks (tests/proof/). Here he stands on it.
  it('let the Warrior, standing at each of their treasures, take it', () => {
    const warrior = entry(CHARACTERS, 'warrior');
    const rules = rulesOf(CONTENT);

    const beyond = failing(({ room }) => {
      const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
      return room.treasures.every((treasure) => {
        const sim = createSim({
          seed: 1,
          world,
          lights: [],
          rules,
          treasures: [treasure],
          characters: [
            {
              character: warrior,
              skills: [],
              personality: entry(PERSONALITIES, 'average-player'),
              control: 'player',
              position: treasure.position,
              facing: 0,
            },
          ],
        });
        return handOf(sim, 0).work === 'treasure';
      });
    });

    expect(beyond).toEqual([]);
  });

  // As for the treasures, in 20 seeds: the way to each is the proof's.
  it('let the Warrior, standing at each of their finds, take it', () => {
    const warrior = entry(CHARACTERS, 'warrior');
    let asked = 0;

    const beyond = dungeons.slice(0, 20).flatMap(({ room, plan }) => {
      const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
      // What a guard holds, he cannot take while the guard lives: the proof does (tests/proof/).
      return lying(room).flatMap((find) => {
        asked += 1;
        // A run with a flask to be found needs the pool that it spills, and so the rules of fire.
        const { rules, burnables = [] } = setupOf({ ...room, finds: [find] }, 1);
        const sim = createSim({
          seed: 1,
          world,
          lights: [],
          rules,
          burnables: burnables.filter(({ loose }) => loose),
          finds: [find],
          characters: [
            {
              character: warrior,
              // A weapon is a find only for one who has the skills that it replaces.
              skills: warrior.skills.map((id) => entry(SKILLS, id)),
              personality: entry(PERSONALITIES, 'average-player'),
              control: 'player',
              position: find.position,
              facing: 0,
            },
          ],
        });
        return handOf(sim, 0).work === 'find' ? [] : [`seed ${String(plan.seed)}`];
      });
    });

    expect(asked).toBeGreaterThanOrEqual(20);
    expect(beyond).toEqual([]);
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

  it('have no find, treasure or light where a thing that burns stands', () => {
    const broken = dungeons.flatMap(({ room, plan }) =>
      clearOfThings(room, []).map((fault) => `seed ${String(plan.seed)}: ${fault}`),
    );

    expect(broken).toEqual([]);
  });

  it('do not all look alike', () => {
    const shapes = plans.map(({ templates: placed }) => JSON.stringify(placed));
    const values = (pick: (plan: DungeonPlan) => number): number[] =>
      [...new Set(plans.map(pick))].sort((a, b) => a - b);

    expect(new Set(shapes).size).toBe(SEEDS);
    expect(templates.map(({ id }) => id).filter((id) => uses(id) === 0)).toEqual([]);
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

// Who the kind puts where (slice 20a of docs/milestones/m4-filling.md).
describe('those who begin in the dungeons of the catacombs', () => {
  /** How near two of them may stand, in metres. */
  const APART = 1;
  /** With the player, whom the game puts in. */
  const MOST_CHARACTERS = 12;

  it('are named by their kind with characters and personalities that there are', () => {
    const named = Object.values(DUNGEONS).flatMap(({ fights }) =>
      [...fights.halls, fights.beforeExit, ...fights.side.map(({ group }) => group)].flat(),
    );

    expect(named.length).toBeGreaterThan(0);
    expect(
      named.filter(
        ({ character, personality }) =>
          !Object.hasOwn(CHARACTERS, character) || !Object.hasOwn(PERSONALITIES, personality),
      ),
    ).toEqual([]);
  });

  it('are in 6 to 8 rooms, 7 to 9 of them, and 12 characters at the most', () => {
    expect(failing(({ plan }) => plan.fights.length >= 6 && plan.fights.length <= 8)).toEqual([]);
    expect(failing(({ room }) => room.spawns.length >= 7 && room.spawns.length <= 9)).toEqual([]);
    expect(failing(({ room }) => room.spawns.length + 1 <= MOST_CHARACTERS)).toEqual([]);
  });

  it('are the brute alone in the room before the exit', () => {
    expect(
      failing(({ room, plan }) => {
        const found = plan.fights.filter(({ placed }) => placed === plan.beforeExit);
        const names = found.flatMap(({ spawns }) => spawns.map((i) => room.spawns[i]?.character));
        return found.length === 1 && names.join() === 'orc-brute';
      }),
    ).toEqual([]);
  });

  it('are in halls and side rooms alone, each of them in one room', () => {
    expect(
      failing(({ room, plan }) => {
        const parts = plan.fights.map(({ placed }) => plan.templates[placed]?.part);
        const all = plan.fights.flatMap(({ spawns }) => spawns);
        return (
          parts.every((part) => part === 'main' || part === 'side') &&
          all.join() === room.spawns.map((_, i) => i).join()
        );
      }),
    ).toEqual([]);
  });

  it('stand on a mark of their own room, 1 m or more from one another', () => {
    expect(
      failing(({ room, plan }) => {
        const onMarks = plan.fights.every(({ placed, spawns }) =>
          spawns.every((i) =>
            plan.marks.some(
              ({ mark, position, placed: of }) =>
                of === placed &&
                (mark === 'post' || mark === 'middle') &&
                JSON.stringify(position) === JSON.stringify(room.spawns[i]?.position),
            ),
          ),
        );
        const apart = room.spawns.every(({ position: a }, i) =>
          room.spawns
            .slice(i + 1)
            .every(({ position: b }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) >= APART),
        );
        return onMarks && apart;
      }),
    ).toEqual([]);
  });
});

// Doors into the halls (slice 20b of docs/milestones/m4-filling.md): a fight in one hall does not
// bring those of the next one.
describe('the halls of the catacombs, with their doors shut', () => {
  it('hear no fight of the hall next to them', () => {
    const { fights } = KIND;
    const keenest = Math.max(
      ...[...fights.halls, fights.beforeExit, ...fights.side.map(({ group }) => group)]
        .flat()
        .map(({ character }) => entry(CHARACTERS, character).hearing),
    );
    /** How far the noise of a fight carries to the keenest ear, in metres. */
    const carries = entry(SENSES_RULES, 'rules').noise.fighting * keenest;
    // With those of a web, for webs hang across some of their ways.
    const rules = rulesOf(CONTENT, false, false, true);
    let pairs = 0;
    let margin = Infinity;
    const heard = failing(({ room, plan }) => {
      const world = new FakeWorld(boxesOf(room, PIECES, BURNABLES));
      const { areas, doorways } = room;
      const sim = createSim({ seed: 1, world, lights: [], rules, areas, doorways });
      const halls = plan.fights.filter(({ placed }) => plan.templates[placed]?.part === 'main');
      let least = Infinity;
      // A fight can be on any mark where those of a hall begin, and in its middle.
      const hear = (fought: (typeof halls)[number], listens: (typeof halls)[number]): void => {
        for (const { mark, placed, position } of plan.marks) {
          if (placed !== fought.placed || (mark !== 'post' && mark !== 'middle')) continue;
          for (const i of listens.spawns) {
            const ear = room.spawns[i]?.position ?? expect.fail();
            least = Math.min(least, soundDistance(sim.world, position, ear) - carries);
          }
        }
      };
      halls.slice(1).forEach((next, i) => {
        const before = halls[i] ?? expect.fail();
        pairs += 1;
        hear(before, next);
        hear(next, before);
      });
      margin = Math.min(margin, least);
      return least > 0;
    });
    process.stdout.write(
      `halls next to one another: ${String(pairs)} pairs, a fight carries ${String(carries)} m, ` +
        `the smallest margin ${margin.toFixed(2)} m\n`,
    );

    expect(pairs).toBeGreaterThan(SEEDS);
    expect(margin).toBeLessThan(Infinity);
    expect(heard).toEqual([]);
  });
});
