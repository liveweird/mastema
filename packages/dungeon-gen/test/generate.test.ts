// What holds of every layout (decisions 38 to 40 of docs/milestones/m4.md), with templates of the
// tests' own. The same over the real content is in tests/dungeons.test.ts.
import type {
  DungeonKind,
  Room,
  RoomArea,
  RoomBox,
  RoomDoorway,
  Template,
  TemplateSocket,
} from '@mastema/contracts';
import { describe, expect, it } from 'vitest';

import {
  type Dungeon,
  type DungeonPlan,
  generate,
  GENERATOR_VERSION,
  type PlacedTemplate,
} from '../src';
import {
  BIG,
  CELL,
  CROSSING,
  DEN,
  ENTRY,
  FILLED,
  KIND,
  LONG,
  STAIR_X,
  STAIR_Z,
  STOREY,
  template,
  TEMPLATES,
  WAY_OUT,
  blindHalls,
  detailed,
  digest,
} from './fixtures';

type Side = TemplateSocket['side'];

/** A side of a cell, on a storey. */
interface Door {
  readonly x: number;
  readonly z: number;
  readonly storey: number;
  readonly side: Side;
}

const OPPOSITE: Record<Side, Side> = { '-x': '+x', '+x': '-x', '-z': '+z', '+z': '-z' };

function found(templates: readonly Template[], id: string): Template {
  const template = templates.find((each) => each.id === id);
  if (!template) throw new Error(`no template ${id}`);
  return template;
}

function at<T>(list: readonly T[], index: number): T {
  const item = list[index];
  if (item === undefined) throw new Error(`nothing at ${String(index)}`);
  return item;
}

function doorOf(templates: readonly Template[], placed: PlacedTemplate, socketIndex: number): Door {
  const { cells, sockets } = found(templates, placed.template);
  const { side, cell, storey } = at<TemplateSocket>(sockets, socketIndex);
  const { x, z } = placed.cell;
  const door = { storey: placed.storey + storey, side };
  if (side === '-x') return { ...door, x, z: z + cell };
  if (side === '+x') return { ...door, x: x + cells.x - 1, z: z + cell };
  if (side === '-z') return { ...door, x: x + cell, z };
  return { ...door, x: x + cell, z: z + cells.z - 1 };
}

/** The door that a doorway opens into. */
function facing({ x, z, storey, side }: Door): Door {
  return {
    x: x + (side === '+x' ? 1 : side === '-x' ? -1 : 0),
    z: z + (side === '+z' ? 1 : side === '-z' ? -1 : 0),
    storey,
    side: OPPOSITE[side],
  };
}

const keyOf = ({ x, z, storey, side }: Door): string => [x, z, storey, side].join();

/** The sockets that a plan joins, as `placed socket`. */
const joinedSockets = ({ joins }: DungeonPlan): string[] =>
  joins.flatMap(({ ends }) =>
    ends.map(({ placed, socket }) => `${String(placed)} ${String(socket)}`),
  );

/** The cells that a template of a plan takes, as `x,z`. */
function cellsOf(templates: readonly Template[], placed: PlacedTemplate): string[] {
  const { cells } = found(templates, placed.template);
  return Array.from({ length: cells.x }, (_, i) =>
    Array.from({ length: cells.z }, (_, j) => [placed.cell.x + i, placed.cell.z + j].join()),
  ).flat();
}

/** The lowest storey of a template of a plan, and its highest. */
function storeysOf(templates: readonly Template[], { template, storey }: PlacedTemplate) {
  return { low: storey, high: storey + found(templates, template).rise };
}

/** The pairs of a plan of which the second lies over the first on some cell, by their places. */
function stacked(templates: readonly Template[], plan: DungeonPlan): [number, number][] {
  return plan.templates.flatMap((under, a) => {
    const cells = new Set(cellsOf(templates, under));
    const { high } = storeysOf(templates, under);
    return plan.templates.flatMap((over, b): [number, number][] =>
      storeysOf(templates, over).low > high && cellsOf(templates, over).some((c) => cells.has(c))
        ? [[a, b]]
        : [],
    );
  });
}

/** How many cells the layout spans along x and z. */
function span(templates: readonly Template[], plan: DungeonPlan): { x: number; z: number } {
  const ends = plan.templates.map(({ template, cell }) => {
    const { cells } = found(templates, template);
    return { x: cell.x + cells.x, z: cell.z + cells.z };
  });
  return { x: Math.max(...ends.map(({ x }) => x)), z: Math.max(...ends.map(({ z }) => z)) };
}

/** Where a corner of a template's footprint comes to lie in the room, in metres. */
function cornerOf(
  templates: readonly Template[],
  plan: DungeonPlan,
  placed: PlacedTemplate,
): { x: number; y: number; z: number } {
  const all = span(templates, plan);
  return {
    x: placed.cell.x * CELL - (all.x * CELL) / 2,
    y: placed.storey * STOREY,
    z: placed.cell.z * CELL - (all.z * CELL) / 2,
  };
}

/** The boxes that a room of this plan has to have: each template's, and the plugs left in. */
function boxesExpected(templates: readonly Template[], plan: DungeonPlan): RoomBox[] {
  const joined = new Set(joinedSockets(plan));
  return plan.templates.flatMap((placed, index) => {
    const { boxes, sockets } = found(templates, placed.template);
    const corner = cornerOf(templates, plan, placed);
    const plugs = sockets.flatMap((socket, i) =>
      joined.has(`${String(index)} ${String(i)}`) ? [] : socket.plug.boxes,
    );
    return [...boxes, ...plugs].map(({ stone, centre, size }) => ({
      stone,
      centre: { x: corner.x + centre.x, y: corner.y + centre.y, z: corner.z + centre.z },
      size,
    }));
  });
}

const sorted = (boxes: readonly RoomBox[]): string[] =>
  boxes.map((box) => JSON.stringify(box)).sort();

const ROOM_PARTS = ['entrance', 'main', 'side', 'exit'];
const PATH_PARTS = ['entrance', 'main', 'exit', 'passage', 'stair'];

const ofPart = (plan: DungeonPlan, ...parts: string[]): PlacedTemplate[] =>
  plan.templates.filter(({ part }) => parts.includes(part));

/** How many ways there are beyond the one that joins everything: the loops. */
const loopsOf = (plan: DungeonPlan): number => plan.joins.length - plan.templates.length + 1;

const joinedDirectly = ({ joins }: DungeonPlan, a: number, b: number): boolean =>
  joins.some(
    ({ ends: [one, two] }) =>
      (one.placed === a && two.placed === b) || (one.placed === b && two.placed === a),
  );

/** The places of a plan that the joins lead to from its first, without passing `without`. */
function fromEntrance({ joins }: DungeonPlan, without = -1): Set<number> {
  const seen = new Set([0]);
  for (let grew = true; grew;) {
    grew = false;
    for (const {
      ends: [a, b],
    } of joins) {
      if (a.placed === without || b.placed === without) continue;
      if (seen.has(a.placed) === seen.has(b.placed)) continue;
      seen.add(a.placed).add(b.placed);
      grew = true;
    }
  }
  return seen;
}

const reached = (plan: DungeonPlan): number => fromEntrance(plan).size;

/** The two places that each loop joins, read off the joins: those of a loop follow one another. */
function endsOfLoops({ templates, joins }: DungeonPlan): [number, number][] {
  const ends: [number, number][] = [];
  let from: number | null = null;
  for (const {
    ends: [a, b],
  } of joins) {
    // Each passage of a loop is newer than what it is joined on to. The last join of the loop
    // goes back to what stood before.
    if (templates[b.placed]?.part === 'loop' && b.placed > a.placed) from ??= a.placed;
    else if (from !== null) {
      ends.push([from, b.placed]);
      from = null;
    }
  }
  return ends;
}

const reaches = (plan: DungeonPlan, to: number, without: number): boolean =>
  fromEntrance(plan, without).has(to);

const SEEDS = Array.from({ length: 300 }, (_, seed) => seed);
const DUNGEONS: readonly Dungeon[] = SEEDS.map((seed) => generate(seed, KIND, TEMPLATES));

/** Runs a check over every dungeon and names the seeds that fail it. */
function failing(
  check: (dungeon: Dungeon) => boolean,
  dungeons: readonly Dungeon[] = DUNGEONS,
): number[] {
  return dungeons.filter((dungeon) => !check(dungeon)).map(({ plan }) => plan.seed);
}

describe('generate', () => {
  it('gives the same dungeon for the same seed, and another for another', () => {
    expect(generate(7, KIND, TEMPLATES)).toEqual(generate(7, KIND, TEMPLATES));
    expect(generate(7, KIND, TEMPLATES).room.boxes).not.toEqual(
      generate(8, KIND, TEMPLATES).room.boxes,
    );
  });

  it('counts only the low 32 bits of a seed', () => {
    expect(generate(4294967296 + 5, KIND, TEMPLATES)).toEqual(generate(5, KIND, TEMPLATES));
  });

  it('takes nothing from the order of the templates or of their sockets', () => {
    const turned = [...TEMPLATES].reverse().map((template) => ({
      ...template,
      sockets: [...template.sockets].reverse() as Template['sockets'],
    }));
    for (const seed of SEEDS.slice(0, 50)) {
      const other = generate(seed, KIND, turned);
      const { room, plan } = at(DUNGEONS, seed);

      expect(other.room).toEqual(room);
      expect(other.plan.templates).toEqual(plan.templates);
      expect(other.plan.joins.map(({ at: place }) => place)).toEqual(
        plan.joins.map(({ at: place }) => place),
      );
    }
  });

  it('gives an ordinary room, empty where the kind puts nobody there, and a plan of it', () => {
    const { room, plan } = generate(12, KIND, TEMPLATES);

    expect(room).toMatchObject({ id: 'test-kind-12', atmosphere: 'plain', spawns: [] });
    expect(plan).toMatchObject({ version: GENERATOR_VERSION, seed: 12, fallback: false });
  });

  it('needs no fallback for any of these seeds', () => {
    expect(failing(({ plan }) => !plan.fallback)).toEqual([]);
  });
});

describe('the templates of a layout', () => {
  it('share no cell on one storey', () => {
    expect(
      failing(({ plan }) => {
        const cells = plan.templates.flatMap((placed) => {
          const { low, high } = storeysOf(TEMPLATES, placed);
          return cellsOf(TEMPLATES, placed).flatMap((cell) =>
            Array.from({ length: high - low + 1 }, (_, up) => `${cell},${String(low + up)}`),
          );
        });
        return new Set(cells).size === cells.length;
      }),
    ).toEqual([]);
  });

  it('lie over one another in some of these seeds', () => {
    const seeds = DUNGEONS.filter(({ plan }) => stacked(TEMPLATES, plan).length > 0);

    expect(seeds.length).toBeGreaterThan(20);
  });

  it('join by sockets that face each other on one storey, each socket once', () => {
    expect(
      failing(({ plan }) => {
        const sockets = joinedSockets(plan);
        return (
          new Set(sockets).size === sockets.length &&
          plan.joins.every(({ ends: [a, b] }) => {
            const one = doorOf(TEMPLATES, at(plan.templates, a.placed), a.socket);
            const two = doorOf(TEMPLATES, at(plan.templates, b.placed), b.socket);
            return keyOf(facing(one)) === keyOf(two);
          })
        );
      }),
    ).toEqual([]);
  });

  it('say where each doorway between them is, in the room', () => {
    for (const { plan } of DUNGEONS.slice(0, 50)) {
      const all = span(TEMPLATES, plan);
      for (const {
        ends: [{ placed, socket }],
        at: place,
      } of plan.joins) {
        const door = doorOf(TEMPLATES, at(plan.templates, placed), socket);
        const across = facing(door);

        expect(place).toEqual({
          x: ((door.x + across.x + 1) / 2) * CELL - (all.x * CELL) / 2,
          y: door.storey * STOREY,
          z: ((door.z + across.z + 1) / 2) * CELL - (all.z * CELL) / 2,
        });
      }
    }
  });

  it('are in the room with the plug of every socket that nothing joins, and no other', () => {
    expect(
      failing(
        ({ room, plan }) =>
          JSON.stringify(sorted(room.boxes)) ===
          JSON.stringify(sorted(boxesExpected(TEMPLATES, plan))),
      ),
    ).toEqual([]);
  });

  // Each gets its plug: a wall of twice the thickness, which overlaps as two walls side by side do.
  it('stay walled up on both sides where two sockets face each other and neither is joined', () => {
    let pairs = 0;
    for (const { room, plan } of DUNGEONS) {
      const present = new Set(room.boxes.map(({ centre }) => JSON.stringify(centre)));
      const joined = new Set(joinedSockets(plan));
      const open = new Map(
        plan.templates.flatMap((placed, index) =>
          found(TEMPLATES, placed.template).sockets.flatMap((socket, i) => {
            if (joined.has(`${String(index)} ${String(i)}`)) return [];
            const corner = cornerOf(TEMPLATES, plan, placed);
            const plugged = socket.plug.boxes.every(({ centre }) =>
              present.has(
                JSON.stringify({
                  x: corner.x + centre.x,
                  y: corner.y + centre.y,
                  z: corner.z + centre.z,
                }),
              ),
            );
            const door = doorOf(TEMPLATES, placed, i);
            return [[keyOf(door), { door, plugged }] as const];
          }),
        ),
      );
      for (const { door, plugged } of open.values()) {
        const other = open.get(keyOf(facing(door)));
        if (!other) continue;
        pairs++;
        expect(plugged && other.plugged, `seed ${String(plan.seed)}`).toBe(true);
      }
    }
    expect(pairs).toBeGreaterThan(0);
  });

  it('are all reached from the first, the entrance, over the joins', () => {
    expect(
      failing(
        ({ plan }) =>
          plan.templates[0]?.part === 'entrance' && reached(plan) === plan.templates.length,
      ),
    ).toEqual([]);
  });
});

/** How far under a floor an area begins, and ends under the floor above it, in metres. */
const UNDER = 0.3;

/**
 * The area that each template of a plan has to have: its footprint, from under its lowest floor to
 * under the floor above its highest.
 */
function areasExpected(templates: readonly Template[], plan: DungeonPlan): RoomArea[] {
  return plan.templates.map((placed) => {
    const { cells, rise } = found(templates, placed.template);
    const corner = cornerOf(templates, plan, placed);
    const low = -UNDER;
    const high = (rise + 1) * STOREY - UNDER;
    const size = { x: cells.x * CELL, y: high - low, z: cells.z * CELL };
    return {
      centre: {
        x: corner.x + size.x / 2,
        y: corner.y + (low + high) / 2,
        z: corner.z + size.z / 2,
      },
      size,
    };
  });
}

/** How deep two boxes reach into each other: 0 where they touch, less where they are apart. */
function depth(a: RoomArea | RoomDoorway, b: RoomArea | RoomDoorway): number {
  return Math.min(
    ...(['x', 'y', 'z'] as const).map(
      (axis) => (a.size[axis] + b.size[axis]) / 2 - Math.abs(a.centre[axis] - b.centre[axis]),
    ),
  );
}

/** Whether a point lies in an area, its border counted. */
const holds = ({ centre, size }: RoomArea, point: Record<'x' | 'y' | 'z', number>): boolean =>
  (['x', 'y', 'z'] as const).every(
    (axis) => Math.abs(point[axis] - centre[axis]) <= size[axis] / 2 + 1e-9,
  );

/** The doorway that each join of a plan has to have: the one of its socket that faces -x or -z. */
function doorwaysExpected(templates: readonly Template[], plan: DungeonPlan): RoomDoorway[] {
  return plan.joins.map(({ ends }) => {
    const [a, b] = ends;
    const facingBack = ends.filter(({ placed, socket }) =>
      ['-x', '-z'].includes(doorOf(templates, at(plan.templates, placed), socket).side),
    );
    expect(facingBack).toHaveLength(1);
    const { placed, socket } = at(facingBack, 0);
    const template = at(plan.templates, placed);
    const { doorway } = at<TemplateSocket>(found(templates, template.template).sockets, socket);
    if (!doorway) throw new Error('a socket without a doorway');
    const corner = cornerOf(templates, plan, template);
    const { x, y, z } = doorway.centre;
    return {
      centre: { x: corner.x + x, y: corner.y + y, z: corner.z + z },
      size: doorway.size,
      between: [a.placed, b.placed],
      door: 'none',
    };
  });
}

describe('the areas of a dungeon', () => {
  it('gives an area for each template, in the order of the plan', () => {
    expect(
      failing(
        ({ room, plan }) =>
          JSON.stringify(room.areas) === JSON.stringify(areasExpected(TEMPLATES, plan)),
      ),
    ).toEqual([]);
  });

  it('lets the areas of what lies over one another touch, and no two areas overlap', () => {
    let over = 0;
    for (const { room, plan } of DUNGEONS) {
      const overlaps = room.areas.flatMap((a, i) =>
        room.areas
          .slice(i + 1)
          .flatMap((b, j) => (depth(a, b) > 1e-9 ? [`${String(i)}, ${String(i + j + 1)}`] : [])),
      );
      expect(overlaps, `seed ${String(plan.seed)}`).toEqual([]);
      for (const [a, b] of stacked(TEMPLATES, plan)) {
        const [under, above] = [at(plan.templates, a), at(plan.templates, b)];
        if (storeysOf(TEMPLATES, above).low !== storeysOf(TEMPLATES, under).high + 1) continue;
        const [low, high] = [at(room.areas, a), at(room.areas, b)];
        over++;

        expect(low.centre.y + low.size.y / 2).toBeCloseTo(high.centre.y - high.size.y / 2, 9);
      }
    }
    expect(over).toBeGreaterThan(0);
  });

  // The order of the list decides between two areas that hold one point.
  it('holds one who stands on a floor in the area of that floor alone', () => {
    const wrong = DUNGEONS.flatMap(({ room, plan }) =>
      plan.templates.flatMap((placed, index) => {
        const { x, z } = at(room.areas, index).centre;
        const { low, high } = storeysOf(TEMPLATES, placed);
        return Array.from({ length: high - low + 1 }, (_, up) => (low + up) * STOREY)
          .filter((y) => {
            const holding = room.areas.filter((area) => holds(area, { x, y, z }));
            return holding.length !== 1 || holding[0] !== room.areas[index];
          })
          .map((y) => `seed ${String(plan.seed)}: ${placed.template} at ${String(y)}`);
      }),
    );

    expect(wrong).toEqual([]);
  });
});

describe('the doorways of a dungeon', () => {
  const NAMED: DungeonKind = { ...KIND, doors: { into: ['side', 'exit'] } };

  it('gives a doorway for each join: what its \u2212x or \u2212z socket states, between its two templates', () => {
    for (const { room, plan } of DUNGEONS) {
      expect(room.doorways).toEqual(doorwaysExpected(TEMPLATES, plan));
    }
  });

  // Nothing that is under a room reaches up into it, and nothing over it reaches down.
  it('lets each doorway reach into the two areas that it joins, and into no third', () => {
    const wrong = DUNGEONS.flatMap(({ room, plan }) =>
      room.doorways.flatMap((doorway, i) => {
        const into = room.areas.flatMap((area, a) => (depth(area, doorway) > 1e-9 ? [a] : []));
        const between = [...doorway.between].sort((a, b) => a - b);
        return into.join() === between.join()
          ? []
          : [`seed ${String(plan.seed)}: doorway ${String(i)} into ${into.join()}`];
      }),
    );

    expect(wrong).toEqual([]);
  });

  it('takes it from what the socket states, and not from its plug', () => {
    // Doorways that are no box of any plug, and plugs with no box to take one from.
    const own = TEMPLATES.map((each) => ({
      ...each,
      sockets: each.sockets.map((socket): TemplateSocket => ({
        ...socket,
        plug: { boxes: [], pieces: [] },
        doorway: socket.doorway && {
          centre: { ...socket.doorway.centre, y: 1 },
          size: { ...socket.doorway.size, y: 2 },
        },
      })) as Template['sockets'],
    }));
    const { room, plan } = generate(1, KIND, own);

    expect(room.doorways).toEqual(doorwaysExpected(own, plan));
    expect(new Set(room.doorways.map(({ size }) => size.y))).toEqual(new Set([2]));
  });

  it('puts a door, shut, into the parts that the kind names, and none elsewhere', () => {
    const seen = new Set<string>();
    for (const seed of SEEDS) {
      const { room, plan } = generate(seed, NAMED, TEMPLATES);
      const wanted = room.doorways.map(({ between }) =>
        between.some((placed) => ['side', 'exit'].includes(at(plan.templates, placed).part))
          ? 'shut'
          : 'none',
      );
      const doors = room.doorways.map(({ door }) => door);
      for (const door of doors) seen.add(door);

      expect(doors, `seed ${String(seed)}`).toEqual(wanted);
    }
    expect(seen).toEqual(new Set(['none', 'shut']));
  });

  it('draws no chance for its doors', () => {
    const open = ({ doorways, ...room }: Room): unknown => ({
      ...room,
      doorways: doorways.map(({ centre, size, between }) => ({ centre, size, between })),
    });
    for (const seed of SEEDS.slice(0, 50)) {
      const named = generate(seed, NAMED, TEMPLATES);
      const { room, plan } = at(DUNGEONS, seed);

      expect(named.plan).toEqual(plan);
      expect(open(named.room)).toEqual(open(room));
    }
  });
});

describe('a dungeon', () => {
  it('has 8 to 10 rooms, 6 to 7 of them on the main path and 2 to 3 off it', () => {
    expect(
      failing(({ plan }) => {
        const rooms = ofPart(plan, ...ROOM_PARTS).length;
        const side = ofPart(plan, 'side').length;
        const main = ofPart(plan, 'entrance', 'main', 'exit').length;
        return rooms >= 8 && rooms <= 10 && main >= 6 && main <= 7 && side >= 2 && side <= 3;
      }),
    ).toEqual([]);
  });

  it('has a treasure mark in each side room', () => {
    expect(
      failing(({ plan }) => {
        const marked = new Set(
          plan.marks.filter(({ mark }) => mark === 'treasure').map(({ placed }) => placed),
        );
        return plan.templates.every(({ part }, index) => part !== 'side' || marked.has(index));
      }),
    ).toEqual([]);
  });

  it('states a treasure at each treasure mark, in the order of the plan, and nowhere else', () => {
    expect(
      failing(({ room, plan }) => {
        const marked = plan.marks
          .filter(({ mark }) => mark === 'treasure')
          .map(({ position }) => ({ position, worth: 0 }));
        return marked.length >= 2 && JSON.stringify(room.treasures) === JSON.stringify(marked);
      }),
    ).toEqual([]);
  });

  /** The place in the plan of the mark that each of these finds lies on, -1 where on none. */
  const marksOf = (finds: Dungeon['room']['finds'], { plan }: Dungeon): number[] =>
    finds.map(({ position }) =>
      plan.marks.findIndex(
        (each) =>
          each.mark === 'find' && JSON.stringify(each.position) === JSON.stringify(position),
      ),
    );

  /** The side rooms of a plan that have these finds, by their places, one for each find. */
  const holding = (finds: Dungeon['room']['finds'], dungeon: Dungeon): number[] =>
    marksOf(finds, dungeon).map((mark) => dungeon.plan.marks[mark]?.placed ?? -1);

  /** Whether these are so many side rooms, each another, in the order of the plan. */
  const areSides = (places: readonly number[], { plan }: Dungeon): boolean =>
    places.length >= 1 &&
    places.length <= 2 &&
    places.every((place) => plan.templates[place]?.part === 'side') &&
    places.every((place, i) => i === 0 || place > (places[i - 1] ?? place));

  it('has its item on a mark find of 1 to 2 side rooms, in the order of the plan', () => {
    expect(
      failing(
        (dungeon) =>
          areSides(holding(dungeon.room.finds, dungeon), dungeon) &&
          dungeon.room.finds.every(({ item }) => item === 'flask-of-the-test'),
      ),
    ).toEqual([]);
    // Both numbers come up, and so does a side room other than the first.
    expect(new Set(DUNGEONS.map(({ room }) => room.finds.length))).toEqual(new Set([1, 2]));
    expect(
      DUNGEONS.some((dungeon) => {
        const sides = dungeon.plan.templates.flatMap(({ part }, i) => (part === 'side' ? [i] : []));
        return !holding(dungeon.room.finds, dungeon).includes(sides[0] ?? -1);
      }),
    ).toBe(true);
  });

  it('has no more finds than there are side rooms with the mark, and none where none has it', () => {
    const many: DungeonKind = {
      ...KIND,
      finds: [{ items: ['many'], count: { least: 8, most: 8 } }],
    };
    const unmarked = TEMPLATES.map((each) => ({
      ...each,
      marks: each.marks.filter(({ mark }) => mark !== 'find'),
    }));
    for (const seed of SEEDS.slice(0, 50)) {
      const { room, plan } = generate(seed, many, TEMPLATES);

      expect(room.finds).toHaveLength(ofPart(plan, 'side').length);
      expect(generate(seed, KIND, unmarked).room.finds).toEqual([]);
    }
  });

  // What lies there is drawn from a stream of its own: a change of the kind moves nothing else.
  it('draws its finds after all else, so that they move no template, join or mark', () => {
    const none: DungeonKind = { ...KIND, finds: [] };
    for (const seed of SEEDS.slice(0, 50)) {
      const { room, plan } = at(DUNGEONS, seed);
      const bare = generate(seed, none, TEMPLATES);

      expect(bare.room).toEqual({ ...room, finds: [] });
      expect(bare.plan).toEqual(plan);
    }
  });

  const TWO_ROWS: DungeonKind = {
    ...KIND,
    finds: [...KIND.finds, { items: ['red', 'green', 'blue'], count: { least: 1, most: 2 } }],
  };

  it('draws each row of its finds for itself, so that one moves none before it', () => {
    let second = 0;
    for (const seed of SEEDS.slice(0, 50)) {
      const dungeon = generate(seed, TWO_ROWS, TEMPLATES);
      const { finds } = dungeon.room;
      const first = at(DUNGEONS, seed).room.finds;

      expect(finds.slice(0, first.length)).toEqual(first);
      const rest = finds.slice(first.length);
      expect(areSides(holding(rest, dungeon), dungeon), `seed ${String(seed)}`).toBe(true);
      // Items of one row are dealt in turn: two of them differ.
      expect(new Set(rest.map(({ item }) => item)).size).toBe(rest.length);
      second += rest.length;
    }
    expect(second).toBeGreaterThan(50);
  });

  it('lays no two finds on one mark, and a later row on the next mark of a room', () => {
    let shared = 0;
    for (const seed of SEEDS.slice(0, 50)) {
      const dungeon = generate(seed, TWO_ROWS, TEMPLATES);
      const marks = marksOf(dungeon.room.finds, dungeon);

      expect(marks).not.toContain(-1);
      expect(new Set(marks).size).toBe(marks.length);
      const rooms = holding(dungeon.room.finds, dungeon);
      shared += rooms.length - new Set(rooms).size;
    }
    expect(shared).toBeGreaterThan(0);
  });

  it('gives a room no more finds than it has marks', () => {
    const many: DungeonKind['finds'][number] = {
      items: ['many'],
      count: { least: 8, most: 8 },
    };
    for (const seed of SEEDS.slice(0, 20)) {
      const { room, plan } = generate(seed, { ...KIND, finds: [many, many, many] }, TEMPLATES);

      // Each den has two marks, so the third row has no room left.
      expect(room.finds).toHaveLength(2 * ofPart(plan, 'side').length);
    }
  });

  /** Guards of four kinds drop something, by the chance of each. */
  const dropping = (chance: number, last = chance): DungeonKind => ({
    ...FILLED,
    drops: [
      { character: 'first', chance, items: ['red'] },
      { character: 'second', chance, items: ['red'] },
      { character: 'side-one', chance, items: ['green', 'blue'] },
      { character: 'last', chance: last, items: ['red'] },
    ],
  });
  /** The finds that a guard holds, and those of the rows. */
  const heldIn = ({ room }: Dungeon) => room.finds.filter(({ heldBy }) => heldBy !== null);
  const lyingIn = ({ room }: Dungeon) => room.finds.filter(({ heldBy }) => heldBy === null);
  /** Each drop as its holder's character, its item and the place of its holder. */
  const dropsOf = (dungeon: Dungeon) =>
    heldIn(dungeon).map(({ item, heldBy }) => ({
      character: dungeon.room.spawns[heldBy ?? -1]?.character,
      item,
      heldBy,
    }));
  const some = SEEDS.slice(0, 50);

  it('has no drop where the chance is 0, and one for each guard of a row where it is 1', () => {
    for (const seed of some) {
      expect(heldIn(generate(seed, dropping(0), TEMPLATES))).toEqual([]);

      const dungeon = generate(seed, dropping(1), TEMPLATES);
      const guards = dungeon.room.spawns.flatMap(({ character }, i) =>
        ['first', 'second', 'side-one', 'last'].includes(character) ? [i] : [],
      );
      expect(heldIn(dungeon).map(({ heldBy }) => heldBy)).toEqual(guards);
    }
  });

  it('states each drop where its holder starts, an item of his row, after the finds of the rows', () => {
    const items = new Set<string>();
    for (const seed of some) {
      const dungeon = generate(seed, dropping(1), TEMPLATES);
      const { finds, spawns } = dungeon.room;

      expect(finds).toEqual([...lyingIn(dungeon), ...heldIn(dungeon)]);
      for (const { item, position, heldBy } of heldIn(dungeon)) {
        const holder = spawns[heldBy ?? -1];
        const row = dropping(1).drops.find(({ character }) => character === holder?.character);
        expect(position).toEqual(holder?.position);
        expect(row?.items).toContain(item);
        items.add(item);
      }
    }
    expect([...items].sort()).toEqual(['blue', 'green', 'red']);
  });

  it('gives the same drops for the same seed', () => {
    for (const seed of some) {
      const kind = dropping(0.5);
      expect(generate(seed, kind, TEMPLATES).room.finds).toEqual(
        generate(seed, kind, TEMPLATES).room.finds,
      );
    }
  });

  it('draws its drops after all else, so that they move no find of a row and nothing of a room', () => {
    for (const seed of some) {
      const bare = generate(seed, FILLED, TEMPLATES);
      const dungeon = generate(seed, dropping(1), TEMPLATES);

      expect({ ...dungeon.room, finds: lyingIn(dungeon) }).toEqual(bare.room);
      expect(dungeon.plan).toEqual(bare.plan);
    }
  });

  // Every guard takes its two numbers, whether he has a row or not and whether he carries or not.
  it('draws for each guard alike, so that a change of one row moves no drop of another', () => {
    const half = dropping(0.5);
    const changed: readonly DungeonKind['drops'][] = [
      half.drops.slice(1),
      half.drops.map((row) => (row.character === 'first' ? { ...row, chance: 1 } : row)),
      half.drops.map((row) => (row.character === 'first' ? { ...row, chance: 0 } : row)),
      half.drops.map((row) =>
        row.character === 'first' ? { ...row, items: ['a', 'b', 'c'] } : row,
      ),
    ];
    const others = (dungeon: Dungeon) =>
      dropsOf(dungeon).filter(({ character }) => character !== 'first');
    let held = 0;
    for (const seed of some) {
      const first = generate(seed, half, TEMPLATES);
      held += others(first).length;
      for (const drops of changed) {
        expect(others(generate(seed, { ...half, drops }, TEMPLATES))).toEqual(others(first));
      }
    }
    expect(held).toBeGreaterThan(50);
  });

  it('gives a guard a drop about as often as its row says', () => {
    const kind = dropping(0.2, 0.7);
    const shares = ['first', 'last'].map((of) => {
      let guards = 0;
      let held = 0;
      for (const seed of SEEDS) {
        const dungeon = generate(seed, kind, TEMPLATES);
        guards += dungeon.room.spawns.filter(({ character }) => character === of).length;
        held += dropsOf(dungeon).filter(({ character }) => character === of).length;
      }
      return held / guards;
    });

    expect(Math.abs((shares[0] ?? 0) - 0.2)).toBeLessThan(0.07);
    expect(Math.abs((shares[1] ?? 0) - 0.7)).toBeLessThan(0.07);
  });

  it('has 1 to 3 stairs on its main path', () => {
    expect(
      failing(({ plan }) => {
        const stairs = ofPart(plan, 'stair').length;
        return stairs >= 1 && stairs <= 3;
      }),
    ).toEqual([]);
  });

  it('has 1 to 2 loops', () => {
    expect(failing(({ plan }) => loopsOf(plan) >= 1 && loopsOf(plan) <= 2)).toEqual([]);
  });

  it('has a loop no longer than the kind says, between two that are not joined already', () => {
    const kind: DungeonKind = { ...KIND, loops: { least: 1, most: 1 }, loopCells: 3 };
    const dungeons = SEEDS.map((seed) => generate(seed, kind, TEMPLATES));

    expect(
      failing(({ plan }) => {
        const loop = new Set(
          plan.templates.flatMap(({ part }, index) => (part === 'loop' ? [index] : [])),
        );
        const ends = plan.joins.flatMap(({ ends: [a, b] }) =>
          loop.has(a.placed) === loop.has(b.placed)
            ? []
            : [loop.has(a.placed) ? b.placed : a.placed],
        );
        return (
          plan.fallback ||
          (loop.size >= 1 &&
            loop.size <= 3 &&
            ends.length === 2 &&
            ends[0] !== ends[1] &&
            !joinedDirectly(plan, at(ends, 0), at(ends, 1)))
        );
      }, dungeons),
    ).toEqual([]);
    expect(dungeons.filter(({ plan }) => !plan.fallback).length).toBeGreaterThan(290);
  });

  it('names the room before the exit, and leads to the exit through it alone', () => {
    expect(
      failing(({ plan }) => {
        const exit = plan.templates.findIndex(({ part }) => part === 'exit');
        const main = plan.templates.flatMap(({ part }, i) => (part === 'main' ? [i] : []));
        return plan.beforeExit === main.at(-1) && !reaches(plan, exit, plan.beforeExit);
      }),
    ).toEqual([]);
  });

  it('still has loops that pass other rooms of the main path by', () => {
    const passed = DUNGEONS.filter(({ plan }) => {
      const main = plan.templates.flatMap(({ part }, i) => (part === 'main' ? [i] : []));
      const exit = plan.templates.findIndex(({ part }) => part === 'exit');
      return main.slice(0, -1).some((room) => reaches(plan, exit, room));
    });
    expect(passed.length).toBeGreaterThan(0);
  });

  it('passes the rooms of its main path in order, and the exit is the last', () => {
    expect(
      failing(({ plan }) => {
        const path = plan.templates.flatMap(({ part }, index) =>
          PATH_PARTS.includes(part) ? [{ part, index }] : [],
        );
        const rooms = path.filter((_, i) => i % 2 === 0).map(({ part }) => part);
        const between = path.filter((_, i) => i % 2 === 1).map(({ part }) => part);
        return (
          rooms[0] === 'entrance' &&
          rooms.at(-1) === 'exit' &&
          rooms.slice(1, -1).every((part) => part === 'main') &&
          between.every((part) => part === 'passage' || part === 'stair') &&
          path.slice(1).every(({ index }, i) => joinedDirectly(plan, at(path, i).index, index))
        );
      }),
    ).toEqual([]);
  });

  // Decision 38: the camera looks from +x and +z, so what is higher lies away from it.
  it('has no loop that lies wholly on another', () => {
    const onLoop = (plan: DungeonPlan, place: number): boolean =>
      plan.templates[place]?.part === 'loop';
    const holding = (plan: DungeonPlan): boolean => {
      const ends = endsOfLoops(plan);
      return (
        ends.length === plan.joins.length - plan.templates.length + 1 &&
        ends.every(([a, b]) => !onLoop(plan, a) || !onLoop(plan, b))
      );
    };

    expect(failing(({ plan }) => holding(plan))).toEqual([]);
  });

  it('has no side room without a treasure mark, though a template has the role', () => {
    const bare = template({
      id: 'bare',
      kind: 'room',
      roles: ['side'],
      cells: [1, 1],
      doors: [
        ['-x', 0],
        ['+x', 0],
        ['-z', 0],
        ['+z', 0],
      ],
    });
    const used = SEEDS.slice(0, 50).flatMap((seed) =>
      generate(seed, KIND, [...TEMPLATES, bare]).plan.templates.map((each) => each.template),
    );

    expect(used).not.toContain(bare.id);
  });

  it('has loops of passages of one cell, though there are longer ones', () => {
    const long = template({
      id: 'long-passage',
      kind: 'passage',
      cells: [2, 1],
      doors: [
        ['-x', 0],
        ['+x', 0],
        ['-z', 0],
        ['+z', 1],
      ],
    });
    const plans = SEEDS.slice(0, 100).map(
      (seed) => generate(seed, KIND, [...TEMPLATES, long]).plan,
    );
    const parts = plans.flatMap(({ templates }) => templates);

    expect(parts.filter((p) => p.part === 'passage').map((p) => p.template)).toContain(long.id);
    expect(parts.filter((p) => p.part === 'loop').map((p) => p.template)).not.toContain(long.id);
  });

  it('has no stair that goes up towards +x or +z', () => {
    expect(
      failing(({ plan }) =>
        ofPart(plan, 'stair').every((placed) => {
          const { sockets } = found(TEMPLATES, placed.template);
          const high = sockets.find(({ storey }) => storey === 1);
          return high?.side === '-x' || high?.side === '-z';
        }),
      ),
    ).toEqual([]);
  });

  it('has its lowest storey at 0, and its footprint centred on the origin', () => {
    expect(
      failing(({ plan }) => {
        const least = (pick: (placed: PlacedTemplate) => number): number =>
          Math.min(...plan.templates.map(pick));
        return (
          least(({ storey }) => storey) === 0 &&
          least(({ cell }) => cell.x) === 0 &&
          least(({ cell }) => cell.z) === 0
        );
      }),
    ).toEqual([]);
    for (const { room, plan } of DUNGEONS.slice(0, 50)) {
      const floors = room.boxes.filter(({ stone }) => stone === 'floor');
      for (const axis of ['x', 'z'] as const) {
        const least = Math.min(...floors.map(({ centre, size }) => centre[axis] - size[axis] / 2));
        const most = Math.max(...floors.map(({ centre, size }) => centre[axis] + size[axis] / 2));

        expect(least + most, `seed ${String(plan.seed)}, ${axis}`).toBeCloseTo(0);
      }
    }
  });

  it('has the marks of its templates, moved with them', () => {
    for (const { plan } of DUNGEONS.slice(0, 50)) {
      const expected = plan.templates.flatMap((placed, index) => {
        const corner = cornerOf(TEMPLATES, plan, placed);
        return found(TEMPLATES, placed.template).marks.map(({ mark, position }) => ({
          mark,
          placed: index,
          position: {
            x: corner.x + position.x,
            y: corner.y + position.y,
            z: corner.z + position.z,
          },
        }));
      });

      expect(plan.marks).toEqual(expected);
      expect(plan.marks.filter(({ mark }) => mark === 'start')).toHaveLength(1);
      expect(plan.marks.filter(({ mark }) => mark === 'exit')).toHaveLength(1);
    }
  });

  it('moves the pieces and lights of its templates and their plugs with them', () => {
    const piece = { piece: 'urn', position: { x: 1, y: 0, z: 2 }, turn: 90 } as const;
    const light = {
      source: 'torch',
      position: { x: 3, y: 2, z: 1 },
      lit: true,
      mount: 'wall',
      towards: { x: 3, y: 0, z: 5 },
      carriedBy: null,
    } as const;
    const entry: Template = {
      ...ENTRY,
      pieces: [piece],
      lights: [light],
      sockets: ENTRY.sockets.map((socket) => ({
        ...socket,
        plug: { ...socket.plug, pieces: [{ ...piece, piece: 'slab' }] },
      })) as Template['sockets'],
    };
    const templates = TEMPLATES.map((each) => (each.id === ENTRY.id ? entry : each));
    const { room, plan } = generate(3, KIND, templates);
    const corner = cornerOf(templates, plan, at(plan.templates, 0));
    const moved = ({ x, y, z }: { x: number; y: number; z: number }) => ({
      x: corner.x + x,
      y: corner.y + y,
      z: corner.z + z,
    });
    const open = joinedSockets(plan).filter((socket) => socket.startsWith('0 ')).length;

    expect(room.pieces[0]).toEqual({ ...piece, position: moved(piece.position) });
    expect(room.pieces.filter((each) => each.piece === 'slab')).toHaveLength(
      ENTRY.sockets.length - open,
    );
    expect(room.lights).toEqual([
      { ...light, position: moved(light.position), towards: moved(light.towards) },
    ]);
  });
});

describe('the bounds of a layout', () => {
  /** How far out the furthest box of a room reaches along x or z, in metres. */
  const reach = ({ boxes }: Room): number =>
    Math.max(
      ...boxes.flatMap(({ centre, size }) => [
        Math.abs(centre.x) + size.x / 2,
        Math.abs(centre.z) + size.z / 2,
      ]),
    );

  it('keep every coordinate within the 100 m that a room may have', () => {
    const huge = template({
      id: 'huge',
      kind: 'room',
      roles: ['hall'],
      cells: [8, 8],
      doors: [
        ['-x', 3],
        ['+x', 3],
        ['-z', 3],
        ['+z', 3],
      ],
    });
    const templates = TEMPLATES.filter(({ id }) => id !== BIG.id && id !== LONG.id).concat(huge);
    const rooms = SEEDS.slice(0, 100).map((seed) => generate(seed, KIND, templates).room);
    const furthest = Math.max(...rooms.map(reach));

    expect(furthest).toBeLessThanOrEqual(100);
    // Near enough to the bound that the bound is what holds them.
    expect(furthest).toBeGreaterThan(85);
  });

  it('keep to the storeys of the kind', () => {
    const kind: DungeonKind = { ...KIND, storeys: 2 };
    const dungeons = SEEDS.slice(0, 100).map((seed) => generate(seed, kind, TEMPLATES));

    expect(
      failing(
        ({ plan }) =>
          plan.templates.every(
            ({ storey, template }) => storey + found(TEMPLATES, template).rise <= 1,
          ),
        dungeons,
      ),
    ).toEqual([]);
    expect(dungeons.filter(({ plan }) => !plan.fallback).length).toBeGreaterThan(90);
  });
});

describe('the attempts and the fallback', () => {
  it('goes back a room when nothing fits', () => {
    // A hall that cannot be left, listed beside those that can.
    const blind = template({
      id: 'blind',
      kind: 'room',
      roles: ['hall'],
      cells: [1, 1],
      doors: [['-x', 0]],
    });
    // No loop is asked for: a layout without a way for one is not what this is about.
    const kind: DungeonKind = { ...KIND, attempts: 1, loops: { least: 0, most: 2 } };
    const dungeons = SEEDS.map((seed) => generate(seed, kind, [...TEMPLATES, blind]));

    expect(failing(({ plan }) => !plan.fallback, dungeons)).toEqual([]);
  });

  it('takes the first layout that holds, each attempt with its own chance', () => {
    // A loop of one cell is rarely there to be had.
    const kind: DungeonKind = { ...KIND, loopCells: 1 };
    const later = SEEDS.map((seed) => generate(seed, kind, TEMPLATES)).find(
      ({ plan }) => !plan.fallback && plan.attempt > 0,
    );
    if (!later) throw new Error('no seed that needs a second attempt');
    const { seed, attempt } = later.plan;

    const short = generate(seed, { ...kind, attempts: attempt }, TEMPLATES);
    expect(short.plan).toMatchObject({ fallback: true, attempt });
    expect(generate(seed, { ...kind, attempts: attempt + 1 }, TEMPLATES)).toEqual(later);
  });

  it.each([
    ['there is no stair', [STAIR_X, STAIR_Z]],
    ['there is no side room', [DEN]],
  ])('gives a row of rooms where %s, and the plan says so', (_why, without) => {
    const templates = TEMPLATES.filter((template) => !without.includes(template));
    const { room, plan } = generate(5, KIND, templates);

    expect(plan).toMatchObject({ fallback: true, attempt: KIND.attempts, seed: 5 });
    expect(plan.templates.map(({ part }) => part)).toEqual([
      'entrance',
      'main',
      'main',
      'main',
      'main',
      'exit',
    ]);
    expect(plan.templates.every(({ storey }) => storey === 0)).toBe(true);
    // A row along x, each joined straight to the next.
    for (const {
      ends: [a, b],
    } of plan.joins) {
      expect(b.placed).toBe(a.placed + 1);
      expect(doorOf(templates, at(plan.templates, a.placed), a.socket).side).toBe('+x');
    }
    expect(plan.joins).toHaveLength(5);
    expect(sorted(room.boxes)).toEqual(sorted(boxesExpected(templates, plan)));
    expect(plan.marks.filter(({ mark }) => mark === 'start')).toHaveLength(1);
    // The row has no side room, and so nothing lies in it.
    expect(room.finds).toEqual([]);
  });

  it('throws where the templates cannot even stand in a row', () => {
    const templates = TEMPLATES.filter((template) => template !== WAY_OUT);

    expect(() => generate(1, KIND, templates)).toThrow(
      'the row of 6 rooms that test-kind falls back on cannot be laid out',
    );
  });

  it('leaves out of the row a hall that cannot be left towards +x', () => {
    const dead = template({
      id: 'aaa-dead',
      kind: 'room',
      roles: ['hall'],
      cells: [1, 1],
      doors: [['-x', 0]],
    });
    const templates = [...TEMPLATES, dead].filter((each) => each.kind !== 'stair');
    const { plan } = generate(1, KIND, templates);

    expect(plan.fallback).toBe(true);
    expect(plan.templates.map((each) => each.template)).not.toContain(dead.id);
  });

  // The entrance takes 2 cells, each hall 3 and the exit 3, and a layout may span 48 of 4 m.
  it('has a row of as many rooms as fit side by side within 100 m, and throws for more', () => {
    const none = TEMPLATES.filter((each) => each.kind !== 'stair');
    const asking = (rooms: number): DungeonKind => ({
      ...KIND,
      attempts: 1,
      mainRooms: { least: rooms, most: rooms },
    });

    expect(generate(1, asking(16), none).plan.templates).toHaveLength(16);
    expect(() => generate(1, asking(17), none)).toThrow(
      'the row of 17 rooms that test-kind falls back on cannot be laid out',
    );
  });

  it('needs no passage and no stair for the row', () => {
    const templates = TEMPLATES.filter((template) => template !== CROSSING);

    expect(generate(1, KIND, templates).plan.fallback).toBe(true);
  });
});

/** A list as lines of a few items each. */
const rows = (items: readonly string[], each: number): string[] =>
  Array.from({ length: Math.ceil(items.length / each) }, (_, row) =>
    items.slice(row * each, (row + 1) * each).join(' '),
  );

/** A plan in a few lines, to pin it by: each template, then each join. */
const lines = ({ templates, joins }: DungeonPlan): string[] => [
  ...rows(
    templates.map(
      ({ part, template, cell, storey }) =>
        `${part}:${template}@${[cell.x, cell.z, storey].join()}`,
    ),
    4,
  ),
  ...rows(
    joins.map(({ ends }) =>
      ends.map(({ placed, socket }) => `${String(placed)}.${String(socket)}`).join('='),
    ),
    10,
  ),
];

const PINNED: readonly (readonly string[])[] = [
  [
    'entrance:entry@14,1,1 stair:stair-z@14,3,0 main:long@12,6,0 passage:crossing@11,6,0',
    'main:long@8,5,0 passage:crossing@10,4,0 main:long@11,4,0 passage:crossing@13,3,0',
    'main:long@10,2,0 passage:crossing@9,2,0 main:big@6,1,0 stair:stair-x@3,2,0',
    'exit:way-out@0,1,1 side:den@12,0,0 side:den@12,8,0 loop:crossing@8,7,0',
    'loop:crossing@7,7,0 loop:crossing@7,6,0 loop:crossing@7,5,0 loop:crossing@7,4,0',
    '0.3=1.0 1.1=2.2 2.0=3.1 3.0=4.1 4.2=5.3 5.1=6.0 6.2=7.3 7.0=8.1 8.0=9.1 9.0=10.1',
    '10.0=11.1 11.0=12.1 8.2=13.3 2.3=14.2 4.3=15.2 15.0=16.1 16.2=17.3 17.2=18.3 18.2=19.3 19.2=10.3',
  ],
  [
    'entrance:entry@0,5,1 stair:stair-x@2,6,0 main:big@5,5,0 stair:stair-z@6,2,0',
    'main:long@6,0,1 passage:crossing@9,1,1 main:big@10,0,1 stair:stair-x@13,1,0',
    'main:long@16,1,0 passage:crossing@19,2,0 exit:way-out@18,3,0 side:den@19,0,0',
    'side:den@1,3,1 side:den@19,6,0 loop:crossing@20,2,0 loop:crossing@21,2,0',
    'loop:crossing@21,3,0 loop:crossing@21,4,0 loop:crossing@21,5,0 loop:crossing@21,6,0',
    'loop:crossing@16,3,0 loop:crossing@17,3,0 loop:crossing@17,4,0',
    '0.1=1.0 1.1=2.0 2.2=3.1 3.0=4.3 4.1=5.0 5.1=6.0 6.1=7.0 7.1=8.0 8.1=9.0 9.3=10.2',
    '9.2=11.3 0.2=12.3 10.3=13.2 9.1=14.0 14.1=15.0 15.3=16.2 16.3=17.2 17.3=18.2 18.3=19.2 19.0=13.1',
    '8.3=20.2 20.1=21.0 21.3=22.2 22.1=10.0',
  ],
  [
    'entrance:entry@9,4,0 passage:crossing@10,3,0 main:big@9,0,0 stair:stair-x@6,1,0',
    'main:big@3,0,1 passage:crossing@2,1,1 main:long@0,2,1 passage:crossing@3,3,1',
    'main:long@4,3,1 passage:crossing@7,4,1 main:long@8,4,1 passage:crossing@11,5,1',
    'exit:way-out@10,6,1 side:den@9,6,0 side:den@11,5,0 loop:crossing@11,3,0',
    'loop:crossing@11,4,0',
    '0.2=1.3 1.2=2.3 2.0=3.1 3.0=4.1 4.0=5.1 5.3=6.2 6.1=7.0 7.1=8.0 8.1=9.0 9.1=10.0',
    '10.1=11.0 11.3=12.2 0.3=13.2 0.1=14.0 1.1=15.0 15.3=16.2 16.3=14.2',
  ],
];

describe('version 18 of the generator', () => {
  // Another dungeon for the same input: raise GENERATOR_VERSION, then record these again.
  it('gives these plans for seeds 1, 2 and 3', () => {
    expect(GENERATOR_VERSION).toBe(18);
    expect([1, 2, 3].map((seed) => lines(generate(seed, KIND, TEMPLATES).plan))).toEqual(PINNED);
  });

  // The lines above say where the templates stand. A digest holds all the rest: every box, piece,
  // light, mark and spawn of the room, and every field of the plan.
  it('gives the same rooms and plans, to the last number', () => {
    const rich = TEMPLATES.map(detailed);
    const one = { least: 1, most: 1 };
    const kind = {
      ...FILLED,
      bearers: { characters: ['third', 'side-one'], count: { least: 1, most: 2 } },
      dressing: { ...FILLED.dressing, shafts: one, pyres: one },
    };
    const seeds = [1, 2, 3].map((seed) => generate(seed, kind, rich));
    const later = generate(5, { ...kind, loopCells: 1 }, rich);
    // So many halls that cannot be left that attempts run out of rooms to put down.
    const dead = generate(1, kind, [...rich, ...blindHalls(150)]);
    const row = generate(1, { ...kind, attempts: 1, stairs: { least: 32, most: 32 } }, rich);

    expect([later.plan.attempt, row.plan.fallback]).toEqual([1, true]);
    expect(dead.plan.attempt).toBeGreaterThan(0);
    for (const source of ['fungus', 'shaft', 'pyre']) {
      expect(seeds.some(({ room }) => room.lights.some((light) => light.source === source))).toBe(
        true,
      );
    }
    expect([...seeds, later, dead, row].map(digest)).toEqual([
      '40341ca9',
      '28b65560',
      '16839e81',
      'e1781645',
      '8692481d',
      'b425cbcf',
    ]);
  });
});
