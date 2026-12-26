// What must hold in content/templates/ and content/dungeons/, beyond what their schemas can say. A
// dungeon is put together from these by their sockets, so what does not fit here does not fit there.
import type { RoomBox, Template, TemplateSocket } from '@mastema/contracts';
import { CLEARANCE, STEP } from '@mastema/sim';
import { describe, expect, it } from 'vitest';

import { CHARACTERS, DUNGEONS, entry, PIECES, TEMPLATES } from '../apps/game/src/content';
import { boxesOf } from '../apps/game/src/world/pieces';

const KIND = entry(DUNGEONS, 'catacombs');
const { cell, storey } = KIND;

/** How far the boxes of a template reach past its footprint, in metres. */
const OVER = 0.05;
/** The width of a doorway, in the middle of a cell's side, in metres. */
const DOORWAY = 2;
/** A rounding error in the content's decimals is not a gap. */
const ROUNDING = 1e-9;

/** How far in from a side of the footprint a wall on it lies, at the most, in metres. */
const BAND = 0.3;
/** The highest that a wall on a side towards the camera ends above its floor, in metres. */
const LOW = KIND.hides.lowWall;
/**
 * The sides of the stairs whose wall climbs with the treads, in flights of six: a flight ends 1 m
 * above its highest tread, and so this far above its lowest.
 */
const PARAPETS: Readonly<Record<string, TemplateSocket['side']>> = {
  'plain-stair-x': '+z',
  'plain-stair-z': '+x',
};
const PARAPET = LOW + 5 * 0.125;

const RADII = Object.values(CHARACTERS).map(({ radius }) => radius);
const HEIGHTS = Object.values(CHARACTERS).map(({ height }) => height);
/** The largest body of the game: what it gets through, every body does. */
const LARGEST = { radius: Math.max(...RADII), height: Math.max(...HEIGHTS) };

const templates = Object.values(TEMPLATES);
const stairs = templates.filter(({ kind }) => kind === 'stair');

const top = ({ centre, size }: RoomBox): number => centre.y + size.y / 2;
const bottom = ({ centre, size }: RoomBox): number => centre.y - size.y / 2;

/** The solid boxes of a template, with the plugs of these sockets in. */
function solid(
  { id, boxes, pieces }: Template,
  plugged: readonly TemplateSocket[] = [],
): readonly RoomBox[] {
  return boxesOf(
    {
      id,
      atmosphere: KIND.atmosphere,
      boxes: [...boxes, ...plugged.flatMap(({ plug }) => plug.boxes)],
      pieces: [...pieces, ...plugged.flatMap(({ plug }) => plug.pieces)],
      lights: [],
      spawns: [],
      areas: [],
      doorways: [],
    },
    PIECES,
  );
}

const closed = (template: Template): readonly RoomBox[] => solid(template, template.sockets);

/** The length of a template along x and along z, in metres. */
const extent = ({ cells }: Template): { x: number; z: number } => ({
  x: cells.x * cell,
  z: cells.z * cell,
});

const acrossX = (side: TemplateSocket['side']): boolean => side === '+x' || side === '-x';

const covers = ({ centre, size }: RoomBox, x: number, z: number): boolean =>
  Math.abs(x - centre.x) <= size.x / 2 && Math.abs(z - centre.z) <= size.z / 2;

/** The boxes over or under a point of the floor plan. */
const column = (boxes: readonly RoomBox[], x: number, z: number): readonly RoomBox[] =>
  boxes.filter((box) => covers(box, x, z));

/** The highest top of a column that one at height `y` steps onto or falls to, or -Infinity. */
function ground(boxes: readonly RoomBox[], y: number): number {
  let found = -Infinity;
  for (const box of boxes) {
    const height = top(box);
    if (height > found && height <= y + STEP + ROUNDING) found = height;
  }
  // So that two sums of the same height are the same number.
  return Math.round(found * 1e6) / 1e6;
}

/** Whether something of a column stands where one at height `y` would have its body. */
function inTheWay(boxes: readonly RoomBox[], y: number, height: number): boolean {
  return boxes.some((box) => top(box) > y + STEP + ROUNDING && bottom(box) < y + height);
}

/** How far apart the places of a walk are, in metres: no slit that the content allows is missed. */
const GRID = 0.05;

interface Place {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface Exit {
  readonly side: TemplateSocket['side'];
  /** Where along that side. */
  readonly along: number;
  /** The height of the feet. */
  readonly y: number;
}

/**
 * The places that the largest body walks to from one, by decisions 8 to 11 and 14 of
 * docs/milestones/m4.md: it stands on what is under its middle, steps up or down by a step, walks
 * over no edge, and no move puts it into a box. `grid` is how far apart the places are, in metres:
 * on a stair the largest body has only 4 cm to spare on each tread. It stays in the footprint.
 */
function walk(
  template: Template,
  boxes: readonly RoomBox[],
  grid: number,
): (from: Place) => (to: Place) => boolean {
  const length = extent(template);
  const [columns, rows] = [Math.round(length.x / grid) + 1, Math.round(length.z / grid) + 1];
  const keep = LARGEST.radius + CLEARANCE - ROUNDING;
  interface Spot {
    readonly under: readonly RoomBox[];
    readonly near: readonly RoomBox[];
  }
  const spots = new Array<Spot | undefined>(columns * rows);
  const spot = (i: number, j: number): Spot =>
    (spots[i * rows + j] ??= {
      under: column(boxes, i * grid, j * grid),
      near: boxes.filter((box) => distance(box, i * grid, j * grid) < keep),
    });
  const room = (i: number, j: number, y: number): boolean =>
    !inTheWay(spot(i, j).near, y, LARGEST.height);
  const nearest = ({ x, z }: Place): [number, number] => [
    Math.round(x / grid),
    Math.round(z / grid),
  ];

  return (from) => {
    // Which places have been walked to, one sheet for each height of the feet.
    const sheets = new Map<number, Uint8Array>();
    const open: [number, number, number][] = [];
    const reach = (i: number, j: number, y: number): void => {
      let sheet = sheets.get(y);
      if (!sheet) sheets.set(y, (sheet = new Uint8Array(columns * rows)));
      if (sheet[i * rows + j] === 1) return;
      sheet[i * rows + j] = 1;
      open.push([i, j, y]);
    };
    const [startI, startJ] = nearest(from);
    if (room(startI, startJ, from.y)) reach(startI, startJ, from.y);
    for (let next = open.pop(); next; next = open.pop()) {
      const [i, j, y] = next;
      for (const [k, l] of [
        [i - 1, j],
        [i + 1, j],
        [i, j - 1],
        [i, j + 1],
      ] as const) {
        if (k < 0 || l < 0 || k >= columns || l >= rows || !room(k, l, y)) continue;
        const under = ground(spot(k, l).under, y);
        // An edge stops a walk, and no change of height may put the body into a box.
        if (under >= y - STEP - ROUNDING && (under === y || room(k, l, under))) reach(k, l, under);
      }
    }
    return (to) => {
      const [i, j] = nearest(to);
      return sheets.get(to.y)?.[i * rows + j] === 1;
    };
  };
}

/** The middle of a socket's doorway on the border of the footprint, at the floor of its storey. */
function doorstep(template: Template, socket: TemplateSocket): Place {
  const along = (socket.cell + 0.5) * cell;
  const length = extent(template);
  const y = socket.storey * storey;
  switch (socket.side) {
    case '-x':
      return { x: 0, y, z: along };
    case '+x':
      return { x: length.x, y, z: along };
    case '-z':
      return { x: along, y, z: 0 };
    case '+z':
      return { x: along, y, z: length.z };
  }
}

/** The places of a template's footprint that have no floor at all under them. */
function holes(template: Template): string[] {
  // Every plug out: what lies under a plug is floor once the socket is used.
  const boxes = solid(template);
  const length = extent(template);
  const found: string[] = [];
  for (let i = 0; i < Math.round(length.x / GRID); i++) {
    for (let j = 0; j < Math.round(length.z / GRID); j++) {
      const [x, z] = [(i + 0.5) * GRID, (j + 0.5) * GRID];
      if (ground(column(boxes, x, z), template.rise * storey) === -Infinity) {
        found.push([x.toFixed(3), z.toFixed(3)].join());
      }
    }
  }
  return found;
}

/**
 * The boxes that nothing carries: neither do they reach down to the floor of the lowest storey, nor
 * do they hang on one that is carried, by the 5 cm that boxes meet by.
 */
function floating(boxes: readonly RoomBox[]): readonly RoomBox[] {
  let held = boxes.filter((box) => bottom(box) <= ROUNDING);
  let left = boxes.filter((box) => !held.includes(box));
  while (held.length > 0) {
    held = left.filter((box) => held.some((other) => depth(box, other) >= 0.05 - ROUNDING));
    left = left.filter((box) => !held.includes(box));
  }
  return left;
}

/**
 * How far the highest thing on a side towards the camera stands above the floor beside it, in
 * metres. The corners belong to the walls of the other two sides.
 */
function heightOfSide(template: Template, side: '+x' | '+z'): number {
  const boxes = closed(template);
  const floors = boxes.filter(({ stone }) => stone === 'floor');
  const length = extent(template);
  const [along, border] = side === '+x' ? [length.z, length.x] : [length.x, length.z];
  const at = (boxes: readonly RoomBox[], s: number, inwards: number): readonly RoomBox[] =>
    side === '+x' ? column(boxes, border - inwards, s) : column(boxes, s, border - inwards);
  let highest = -Infinity;
  for (let s = BAND + GRID / 2; s < along - BAND; s += GRID) {
    const floor = ground(at(floors, s, BAND + 0.2), Infinity);
    for (let inwards = GRID / 2; inwards < BAND; inwards += GRID) {
      for (const box of at(boxes, s, inwards)) highest = Math.max(highest, top(box) - floor);
    }
  }
  return highest;
}

/** The middle of a socket's doorway, half a metre inside, at the floor of its storey. */
function inside(template: Template, socket: TemplateSocket): Place {
  const along = (socket.cell + 0.5) * cell;
  const length = extent(template);
  const y = socket.storey * storey;
  switch (socket.side) {
    case '-x':
      return { x: 0.5, y, z: along };
    case '+x':
      return { x: length.x - 0.5, y, z: along };
    case '-z':
      return { x: along, y, z: 0.5 };
    case '+z':
      return { x: along, y, z: length.z - 0.5 };
  }
}

/**
 * Every place where one who starts just inside a doorway gets out of the footprint: by walking,
 * stepping up or falling, as a thing of no width.
 */
function exits(template: Template, boxes: readonly RoomBox[]): Exit[] {
  const length = extent(template);
  const [columns, rows] = [Math.round(length.x / GRID), Math.round(length.z / GRID)];
  const at = (i: number): number => (i + 0.5) * GRID;
  // One column beyond the footprint on each side, for what stands in the way of leaving it.
  const places = range(-1, columns).map((i) =>
    range(-1, rows).map((j) => column(boxes, at(i), at(j))),
  );
  const smallest = Math.min(...HEIGHTS);
  const found = new Map<string, Exit>();
  const seen = new Set<string>();
  const open: [number, number, number][] = [];
  const reach = (i: number, j: number, y: number): void => {
    const key = `${String(i)},${String(j)},${String(y)}`;
    if (seen.has(key)) return;
    seen.add(key);
    open.push([i, j, y]);
  };
  for (const socket of template.sockets) {
    const start = inside(template, socket);
    reach(Math.floor(start.x / GRID), Math.floor(start.z / GRID), start.y);
  }
  for (let next = open.pop(); next; next = open.pop()) {
    const [i, j, y] = next;
    for (const [k, l, side, along] of [
      [i - 1, j, '-x', at(j)],
      [i + 1, j, '+x', at(j)],
      [i, j - 1, '-z', at(i)],
      [i, j + 1, '+z', at(i)],
    ] as const) {
      const there = places[k + 1]?.[l + 1] ?? [];
      if (inTheWay(there, y, smallest)) continue;
      if (k < 0 || l < 0 || k >= columns || l >= rows) {
        found.set(`${side} ${String(along)} ${String(y)}`, { side, along, y });
        continue;
      }
      const under = ground(there, y);
      if (under !== -Infinity) reach(k, l, under);
    }
  }
  return [...found.values()];
}

/** How deep two boxes reach into each other: 0 where they touch, less where they are apart. */
function depth(a: RoomBox, b: RoomBox): number {
  return Math.min(
    ...(['x', 'y', 'z'] as const).map(
      (axis) => (a.size[axis] + b.size[axis]) / 2 - Math.abs(a.centre[axis] - b.centre[axis]),
    ),
  );
}

/** Whether two boxes meet by less than 5 cm or stand less than 5 cm apart. */
const loose = (a: RoomBox, b: RoomBox): boolean => {
  const value = depth(a, b);
  return value < 0.05 - ROUNDING && value > -0.05 + ROUNDING;
};

const moved = (box: RoomBox, x: number, y: number, z: number): RoomBox => ({
  ...box,
  centre: { x: box.centre.x + x, y: box.centre.y + y, z: box.centre.z + z },
});

/** The whole numbers from `from` up to and with `to`. */
const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * Every way in which `b` can lie beside `a` on the lattice with a whole side of a cell in common or
 * corner to corner, towards +x or +z, on the same storey or up to two away, for a stair spans two.
 * In metres.
 */
function besides(a: Template, b: Template): [number, number, number][] {
  return range(-2, 2).flatMap((level) => [
    ...range(-b.cells.z, a.cells.z).map((shift): [number, number, number] => [
      a.cells.x * cell,
      level * storey,
      shift * cell,
    ]),
    ...range(-b.cells.x, a.cells.x).map((shift): [number, number, number] => [
      shift * cell,
      level * storey,
      a.cells.z * cell,
    ]),
  ]);
}

/**
 * The treads of a stair, from its high end to its low end, along the middle of the way between its
 * doorways: the height of each level and how far it runs.
 */
function profile(template: Template): { height: number; run: number }[] {
  const boxes = solid(template);
  const length = extent(template);
  const alongX = template.sockets.some(({ side }) => acrossX(side));
  const fine = 0.005;
  const levels: { height: number; run: number }[] = [];
  for (let i = 0; i < Math.round((alongX ? length.x : length.z) / fine); i++) {
    const s = (i + 0.5) * fine;
    const [x, z] = alongX ? [s, length.z / 2] : [length.x / 2, s];
    const height = ground(column(boxes, x, z), Infinity);
    const last = levels.at(-1);
    if (last?.height === height) last.run += fine;
    else levels.push({ height, run: fine });
  }
  return levels;
}

/**
 * Why no body could walk a stair of these levels (decision 11 of docs/milestones/m4.md): within the
 * treads that a step reaches, the largest body has to get its middle over the next one.
 */
function unwalkable(levels: readonly { height: number; run: number }[]): string[] {
  const needs = Math.max(...RADII) + CLEARANCE;
  return levels.slice(1, -1).flatMap(({ height, run }, index) => {
    // The steps down to this tread and down from it.
    const rises = [
      (levels[index]?.height ?? NaN) - height,
      height - (levels[index + 2]?.height ?? NaN),
    ];
    const rise = Math.max(...rises);
    const reached = Math.floor(STEP / rise + ROUNDING) * run;
    return Math.min(...rises) > 0 && reached >= needs - ROUNDING
      ? []
      : [`level ${String(index + 1)}: rises ${rise.toFixed(3)}, runs ${run.toFixed(3)}`];
  });
}

describe.each(templates)('the template $id', (template) => {
  const { sockets, marks, rise } = template;
  const length = extent(template);

  it('has every socket on the border of its footprint, and no two in one place', () => {
    for (const { side, cell: place, storey: level } of sockets) {
      expect(place, side).toBeLessThan(acrossX(side) ? template.cells.z : template.cells.x);
      expect(level, side).toBeLessThanOrEqual(rise);
    }
    const places = sockets.map((socket) => [socket.side, socket.cell, socket.storey].join());
    expect(new Set(places).size).toBe(sockets.length);
  });

  // The generator makes it the box of a doorway.
  it('the plug of every socket towards −x or −z is one box and no piece', () => {
    for (const { side, cell: place, plug } of sockets.filter(({ side }) => side.startsWith('-'))) {
      expect([plug.boxes.length, plug.pieces.length], `${side} ${String(place)}`).toEqual([1, 0]);
    }
  });

  it('is closed with every plug in: no way leaves it', () => {
    expect(exits(template, closed(template))).toEqual([]);
  });

  it('is left through the doorway of the one socket whose plug is out, and nowhere else', () => {
    for (const socket of sockets) {
      const others = sockets.filter((other) => other !== socket);
      const found = exits(template, solid(template, others));
      const middle = (socket.cell + 0.5) * cell;
      const along = found.map((exit) => exit.along);
      const name = [socket.side, socket.cell, socket.storey].join(' ');

      expect(new Set(found.map(({ side }) => side)), name).toEqual(new Set([socket.side]));
      expect(new Set(found.map(({ y }) => y)), name).toEqual(new Set([socket.storey * storey]));
      // The middle of the outermost places of the walk lies half a place inside the doorway.
      expect(Math.min(...along), name).toBeCloseTo(middle - DOORWAY / 2 + GRID / 2);
      expect(Math.max(...along), name).toBeCloseTo(middle + DOORWAY / 2 - GRID / 2);
    }
  });

  it('has boxes that reach 5 cm past its footprint and no further', () => {
    for (const axis of ['x', 'z'] as const) {
      const boxes = closed(template);
      const least = Math.min(...boxes.map(({ centre, size }) => centre[axis] - size[axis] / 2));
      const most = Math.max(...boxes.map(({ centre, size }) => centre[axis] + size[axis] / 2));

      expect(least, axis).toBeCloseTo(-OVER);
      expect(most, axis).toBeCloseTo(length[axis] + OVER);
    }
  });

  it('has boxes that overlap by 5 cm or more where they meet, and stand clear otherwise', () => {
    const boxes = closed(template);
    const pairs = boxes.flatMap((a, i) =>
      boxes.slice(i + 1).flatMap((b, j) => (loose(a, b) ? [[i, i + j + 1]] : [])),
    );

    expect(pairs).toEqual([]);
  });

  it('marks places that stand on a floor, clear of the walls for every body', () => {
    const boxes = closed(template);
    const tallest = Math.max(...HEIGHTS);
    for (const { mark, position } of marks) {
      const { x, y, z } = position;
      expect(ground(column(boxes, x, z), y), mark).toBe(y);
      const walls = boxes.filter(
        (box) => top(box) > y + STEP + ROUNDING && bottom(box) < y + tallest,
      );
      for (const box of walls) {
        expect(distance(box, x, z), mark).toBeGreaterThan(Math.max(...RADII));
      }
    }
  });

  // Every plug out, for a way goes through a doorway and not only up to it.
  it('lets the largest body walk from each socket to every other and to every mark', () => {
    const from = walk(template, solid(template), template.kind === 'stair' ? 0.02 : GRID);
    const goals = [
      ...sockets.map((socket) => ({
        name: `socket ${socket.side} ${String(socket.cell)}`,
        place: doorstep(template, socket),
      })),
      ...marks.map(({ mark, position }) => ({ name: mark, place: position })),
    ];
    const cut = sockets.flatMap((socket) => {
      const reaches = from(doorstep(template, socket));
      return goals
        .filter(({ place }) => !reaches(place))
        .map(({ name }) => `${socket.side} ${String(socket.cell)} to ${name}`);
    });

    expect(cut).toEqual([]);
  });

  it('has a floor under every place of its footprint', () => {
    expect(holes(template)).toEqual([]);
  });

  it('has no box that nothing carries, with its plugs or without', () => {
    expect(floating(solid(template))).toEqual([]);
    expect(floating(closed(template))).toEqual([]);
  });

  it('has walls towards the camera that it can be seen over', () => {
    for (const side of ['+x', '+z'] as const) {
      const most = PARAPETS[template.id] === side ? PARAPET : LOW;

      expect(heightOfSide(template, side), side).toBeLessThanOrEqual(most + ROUNDING);
    }
  });

  it('has the marks of its kind and roles', () => {
    const count = (mark: string): number => marks.filter((each) => each.mark === mark).length;
    const { kind, roles } = template;

    expect(roles.length > 0).toBe(kind === 'room');
    expect(rise).toBe(kind === 'stair' ? 1 : 0);
    if (kind === 'room') expect(count('middle')).toBe(1);
    expect(count('start')).toBe(roles.includes('entrance') ? 1 : 0);
    expect(count('exit')).toBe(roles.includes('exit') ? 1 : 0);
    expect(count('treasure') > 0).toBe(roles.includes('side'));
  });
});

/** How far a point on the floor is from the outline of a box seen from above; 0 inside it. */
function distance({ centre, size }: RoomBox, x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x - centre.x) - size.x / 2);
  const dz = Math.max(0, Math.abs(z - centre.z) - size.z / 2);
  return Math.sqrt(dx * dx + dz * dz);
}

describe('two templates side by side', () => {
  // Every plug is in, so that whatever one of them can hold at its border is there.
  it('meet in no pair of boxes by less than 5 cm, and leave no slit narrower', () => {
    const found = new Set<string>();
    for (const a of templates) {
      const own = closed(a);
      for (const b of templates) {
        const other = closed(b);
        for (const [x, y, z] of besides(a, b)) {
          const there = other.map((box) => moved(box, x, y, z));
          if (there.some((box) => own.some((mine) => loose(mine, box)))) {
            found.add(`${a.id}, then ${b.id} at ${[x, y, z].join()}`);
          }
        }
      }
    }

    expect([...found]).toEqual([]);
  });
});

describe('a stair', () => {
  it.each(stairs)('$id can be walked by every body, and climbs one storey', (template) => {
    const levels = profile(template);

    expect(levels[0]?.height).toBe(storey);
    expect(levels.at(-1)?.height).toBe(0);
    expect(unwalkable(levels)).toEqual([]);
  });

  // Decision 38: the camera looks from +x and +z, so what is higher lies away from it.
  it.each(stairs)(
    '$id goes down towards +x or +z, from one doorway to the other',
    ({ sockets }) => {
      const [high, low] = [1, 0].map((level) => sockets.filter(({ storey: at }) => at === level));

      expect(sockets).toHaveLength(2);
      expect([high?.[0]?.side, low?.[0]?.side].join()).toMatch(/^(-x,\+x|-z,\+z)$/);
    },
  );

  it.each(stairs)('$id has boxes that each stand on its foot', (template) => {
    expect(solid(template).filter((box) => top(box) > 0 && bottom(box) > 0)).toEqual([]);
  });

  it('of 25 cm on 30 cm, as the drawn ones are, would be caught', () => {
    const levels = [3, 2.75, 2.5].map((height) => ({ height, run: 0.3 }));

    expect(unwalkable(levels)).toEqual(['level 1: rises 0.250, runs 0.300']);
  });
});

describe('the templates of the catacombs', () => {
  it('have a room for each role, a passage and a stair down each way', () => {
    expect(new Set(templates.flatMap(({ roles }) => roles))).toEqual(
      new Set(['entrance', 'hall', 'side', 'exit']),
    );
    expect(templates.some(({ kind }) => kind === 'passage')).toBe(true);
    expect(
      stairs.map(({ sockets }) => sockets.find(({ storey: at }) => at === 0)?.side).sort(),
    ).toEqual(['+x', '+z']);
  });

  it('have a passage that turns every way on one cell', () => {
    const crossing = entry(TEMPLATES, 'plain-crossing');

    expect(crossing.cells).toEqual({ x: 1, z: 1 });
    expect(crossing.sockets.map(({ side }) => side).sort()).toEqual(['+x', '+z', '-x', '-z']);
  });
});

describe('the kind of dungeon', () => {
  it.each(Object.values(DUNGEONS))('$id has no range that ends before it begins', (kind) => {
    for (const key of ['mainRooms', 'sideRooms', 'stairs', 'loops'] as const) {
      expect(kind[key].least, key).toBeLessThanOrEqual(kind[key].most);
    }
    expect(kind.stairs.least).toBeLessThan(kind.mainRooms.least);
  });
});
