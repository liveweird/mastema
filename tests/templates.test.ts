// What must hold in content/templates/ and content/dungeons/, beyond what their schemas can say. A
// dungeon is put together from these by their sockets, so what does not fit here does not fit there.
import type {
  Room,
  RoomBox,
  RoomLight,
  RoomPiece,
  Template,
  TemplateSocket,
} from '@mastema/contracts';
import {
  CLEARANCE,
  createSim,
  FLOOR_WIDTH,
  footingAt,
  groundAt,
  lightLevelAt,
  STEP,
} from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import { describe, expect, it } from 'vitest';

import {
  BURNABLES,
  CHARACTERS,
  COMBAT_RULES,
  DUNGEONS,
  entry,
  FEEL,
  LIGHT_SOURCES,
  PIECES,
  SENSES_RULES,
  TEMPLATES,
} from '../apps/game/src/content';
import { type Thing, withWalls } from '../apps/game/src/render/cut';
import { boxesOf } from '../apps/game/src/world/pieces';
import { reachOf } from '../packages/sim/src/fires';
import { addedBy, JUST_ABOVE, shiningThrough } from '../apps/game/test/light-rules';
import { loosePairs, loosePairsAcross } from '../apps/game/test/room-rules';
import { heightsOf, placeKey, walkedFrom } from '../apps/game/test/standing';
import { buildPiece, PIECES as BUILT } from '../tools/assets/pieces/index.mjs';
import { REACH } from '../tools/assets/pieces/webs.mjs';
import { burnsAt, EVERY_TEMPLATE } from './every-template';
import { PILED } from './piled';

const KIND = entry(DUNGEONS, 'catacombs');
const { cell, storey } = KIND;

/**
 * How far below its floor a box of a template reaches, at the most, in metres. The areas of a
 * dungeon rest on it: `UNDER` in `packages/dungeon-gen/src/emit.ts`.
 */
const DEEPEST = -0.3;
/**
 * How far under the floor above its highest storey a box of a template ends, so that the boxes of
 * templates that lie over one another stay 5 cm apart, in metres.
 */
const HEADROOM = 0.35;

/** How far the boxes of a template reach past its footprint, in metres. */
const OVER = 0.05;
/** How far in from the border of its footprint the face of a wall lies, in metres. */
const WALL = 0.95;
/** How far from every wall a shaft stands at the least, and how high its light hangs, in metres. */
const FROM_WALLS = 2;
const SHAFT_HEIGHT = 5.6;
/** The opening of a doorway, in the middle of a cell's side, in metres. */
const DOORWAY = 1.9;
/**
 * A lane between two solid things, or between one and a wall, is this wide or wider, for the brute to
 * be sure of a way (ADR 0008), or it is closed: under this, nobody fits.
 */
const LANE = 1.5;
const CLOSED = 0.6;
/**
 * The piece inside which no lane is asked for: the two walls of the head of a stair down stand
 * 1.42 m apart, over a well that nobody is to walk.
 */
const WELL = 'stair-head';
/** How far from a fire its floor has to be lit, along x and along z, in metres. */
const BESIDE = 1.5;
/** The light level from which a brain reads one in full: far above darkness. */
const SEEN = entry(SENSES_RULES, 'rules').readsFullFrom;
/** So far above a floor, in metres, a point does not count as inside it. */
const SKIN = 0.02;
/** A rounding error in the content's decimals is not a gap. */
const ROUNDING = 1e-9;

/** How far in from a side of the footprint a wall on it lies, at the most, in metres. */
const BAND = 1;
/** How far along a side the block of a corner reaches: 5 cm past the band of the wall beside it. */
const CORNER = 1.05;
/** How far of it no module of the sides beside it reaches into. */
const OWN_CORNER = 0.9;
/** The highest that a wall on a side towards the camera ends above its floor, in metres. */
const LOW = 1;
/**
 * The sides of the stairs whose wall climbs with the treads, in flights of six: a flight ends 1 m
 * above its highest tread, and so this far above its lowest.
 */
const PARAPETS: Readonly<Record<string, TemplateSocket['side']>> = {
  'crypt-stair-x': '+z',
  'crypt-stair-z': '+x',
};
const PARAPET = LOW + 5 * 0.125;
/**
 * The heights at which a body can stand in the templates that are asked for theirs, in metres.
 * `crypt-hall` and `nave` have a heap of `rubble-a` too, and are stood on at 0.198 as `collapse` is.
 */
const STOOD: Readonly<Record<string, readonly number[]>> = {
  // The floor, and the dais of 75 cm with its six treads.
  chapel: Array.from({ length: 7 }, (_, tread) => tread * 0.125),
  // The floor, and up on a heap of `rubble-a`.
  collapse: [0, 0.198],
};

/** How far over his feet a thing begins that the cut takes for one of the storey above. */
const ABOVE = entry(FEEL, 'standard').view.cut.above;

const RADII = Object.values(CHARACTERS).map(({ radius }) => radius);
const HEIGHTS = Object.values(CHARACTERS).map(({ height }) => height);
/** The largest body of the game: what it gets through, every body does. */
const LARGEST = { radius: Math.max(...RADII), height: Math.max(...HEIGHTS) };

const templates = EVERY_TEMPLATE;
const stairs = templates.filter(({ kind }) => kind === 'stair');

/** The tallest body of the game. */
const TALLEST = Object.values(CHARACTERS).reduce((a, b) => (b.height > a.height ? b : a));

const top = ({ centre, size }: RoomBox): number => centre.y + size.y / 2;
const bottom = ({ centre, size }: RoomBox): number => centre.y - size.y / 2;

/** A template as a room of its own, with the plugs of these sockets in and these lights. */
function roomOf(
  { id, boxes, pieces }: Template,
  plugged: readonly TemplateSocket[] = [],
  lights: readonly RoomLight[] = [],
): Room {
  return {
    id,
    atmosphere: KIND.atmosphere,
    boxes: [...boxes, ...plugged.flatMap(({ plug }) => plug.boxes)],
    pieces: [...pieces, ...plugged.flatMap(({ plug }) => plug.pieces)],
    lights: [...lights],
    spawns: [],
    areas: [],
    doorways: [],
    exits: [],
    treasures: [],
    finds: [],
    burnables: [],
    webs: [],
  };
}

/** The solid boxes of a template, with the plugs of these sockets in. */
function solid(template: Template, plugged: readonly TemplateSocket[] = []): readonly RoomBox[] {
  return boxesOf(roomOf(template, plugged), PIECES, BURNABLES);
}

const closed = (template: Template): readonly RoomBox[] => solid(template, template.sockets);

const isFlight = ({ piece }: RoomPiece): boolean => piece.startsWith('stair-flight-');

/** What of a template one stands on: its own boxes, and the treads of a stair. */
const floorsUnder = (template: Template): readonly RoomBox[] =>
  solid({ ...template, pieces: template.pieces.filter(isFlight) });

/** A box of what stands on the floors of a template, and the piece that it is of. */
interface Standing {
  readonly box: RoomBox;
  readonly piece: string;
}

/** What stands on them, with every plug in. */
function standingOn(template: Template): readonly Standing[] {
  const plugs = template.sockets.flatMap(({ plug }) => plug.pieces);
  return [...template.pieces, ...plugs]
    .filter((placed) => !isFlight(placed))
    .flatMap((placed) =>
      solid({ ...template, boxes: [], pieces: [placed] }).map((box) => ({
        box,
        piece: placed.piece,
      })),
    );
}

/**
 * The heights of the floors at a point of the floor plan: the tops of these boxes on which the
 * largest body has room, so that the floor under a gallery counts as the one on it does.
 */
function floorsAt(boxes: readonly RoomBox[], x: number, z: number): readonly number[] {
  const under = column(boxes, x, z);
  const tops = new Set(under.map((box) => Math.round(top(box) * 1e6) / 1e6));
  return [...tops].filter((height) => !inTheWay(under, height, LARGEST.height));
}

/**
 * The lanes of a template that are neither wide enough nor closed: along x and along z, the gaps
 * between what stands in the way on one line of the floor plan, seen from each height that the line
 * has a floor at, so that a dais is in the way of one who walks beside it. A stair is asked across
 * only, for along it the floor climbs. In a room the higher treads of a stair are in the way.
 */
function narrowLanes(template: Template): string[] {
  const floors = floorsUnder(template);
  const flights = template.kind === 'room' ? template.pieces.filter(isFlight) : [];
  const standing = [
    ...standingOn(template),
    ...flights.flatMap((placed) =>
      solid({ ...template, boxes: [], pieces: [placed] }).map((box) => ({
        box,
        piece: placed.piece,
      })),
    ),
    ...template.boxes.map((box) => ({ box, piece: 'a box of its own' })),
  ];
  const length = extent(template);
  const across = length.x > length.z ? 'z' : 'x';
  const ways: readonly ('x' | 'z')[] = template.kind === 'stair' ? [across] : ['x', 'z'];
  const found = new Set<string>();
  for (const way of ways) {
    const side = way === 'x' ? 'z' : 'x';
    const begins = ({ box }: Standing): number => box.centre[way] - box.size[way] / 2;
    const ends = ({ box }: Standing): number => box.centre[way] + box.size[way] / 2;
    for (let s = GRID / 2; s < length[side]; s += GRID) {
      const heights = new Set<number>();
      for (let t = GRID / 2; t < length[way]; t += GRID) {
        const [x, z] = way === 'x' ? [t, s] : [s, t];
        for (const height of floorsAt(floors, x, z)) heights.add(height);
      }
      for (const floor of heights) {
        const inTheLine = standing
          .filter(
            ({ box }) =>
              Math.abs(s - box.centre[side]) <= box.size[side] / 2 &&
              top(box) > floor + STEP + ROUNDING &&
              bottom(box) < floor + LARGEST.height,
          )
          .sort((a, b) => begins(a) - begins(b));
        // The one of those passed that reaches farthest.
        let last: Standing | undefined;
        for (const next of inTheLine) {
          const gap = last ? begins(next) - ends(last) : 0;
          const inWell = last?.piece === WELL && next.piece === WELL;
          if (last && !inWell && gap >= CLOSED - ROUNDING && gap < LANE - ROUNDING) {
            found.add(
              `along ${way}: ${gap.toFixed(2)} m from ${last.piece} to ${next.piece}, ` +
                `${way} = ${ends(last).toFixed(2)}`,
            );
          }
          if (!last || ends(next) > ends(last)) last = next;
        }
      }
    }
  }
  return [...found];
}

/** Every choice of the sockets whose plugs are in. */
const choices = (sockets: readonly TemplateSocket[]): readonly (readonly TemplateSocket[])[] =>
  sockets.reduce<readonly (readonly TemplateSocket[])[]>(
    (all, socket) => [...all, ...all.map((some) => [...some, socket])],
    [[]],
  );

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
 * on a stair the largest body has only 4 cm to spare on each tread. It stays in the footprint, and
 * goes round a fire as every brain does: the logs of a pyre are low enough to walk on.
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
    !inTheWay(spot(i, j).near, y, LARGEST.height) &&
    !burnsAt(template, { x: i * grid, y, z: j * grid }, LARGEST);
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
  const floors = floorsUnder(template);
  const length = extent(template);
  const [along, border] = side === '+x' ? [length.z, length.x] : [length.x, length.z];
  const at = (boxes: readonly RoomBox[], s: number, inwards: number): readonly RoomBox[] =>
    side === '+x' ? column(boxes, border - inwards, s) : column(boxes, s, border - inwards);
  let highest = -Infinity;
  for (let s = CORNER + GRID / 2; s < along - CORNER; s += GRID) {
    // Each floor or tread of a stair there, and never the top of what stands on it. What begins
    // over the head of one who stands on it is of the storey above.
    const [x, z] = side === '+x' ? [border - BAND - 0.2, s] : [s, border - BAND - 0.2];
    for (const floor of floorsAt(floors, x, z)) {
      for (let inwards = GRID / 2; inwards < BAND; inwards += GRID) {
        for (const box of at(boxes, s, inwards)) {
          if (bottom(box) < floor + LARGEST.height) highest = Math.max(highest, top(box) - floor);
        }
      }
    }
  }
  return highest;
}

/**
 * The same of the block in the corner where the two sides towards the camera meet, over the floor in
 * front of it. It is asked where no module of those sides reaches into it.
 */
function heightOfCorner(template: Template): number {
  const boxes = closed(template);
  const length = extent(template);
  const inFront = column(floorsUnder(template), length.x - BAND - 0.2, length.z - BAND - 0.2);
  const floor = ground(inFront, Infinity);
  let highest = -Infinity;
  for (let x = length.x - GRID / 2; x > length.x - OWN_CORNER; x -= GRID) {
    for (let z = length.z - GRID / 2; z > length.z - OWN_CORNER; z -= GRID) {
      for (const box of column(boxes, x, z)) highest = Math.max(highest, top(box) - floor);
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

/** How far the model of a floor edge reaches: along, under its floor, over it and across. */
const EDGE = { half: 1, under: 0.4, over: 0.03, across: 0.15 };
/** How far apart the points of a face are that are asked whether something covers them. */
const DOTS = 0.1;

/** How a floor edge is turned that faces each way towards the camera. */
const FACING = { x: 270, z: 0 };

/** Whether a floor edge covers a point of a face. */
function edged({ position, turn }: RoomPiece, { x, y, z }: Place): boolean {
  const alongX = turn % 180 === 0;
  return (
    Math.abs(alongX ? x - position.x : z - position.z) <= EDGE.half + ROUNDING &&
    Math.abs(alongX ? z - position.z : x - position.x) <= EDGE.across &&
    y >= position.y - EDGE.under - 0.01 &&
    y <= position.y + EDGE.over
  );
}

/** The middles of every `DOTS` between two ends. */
const dots = (from: number, to: number): number[] =>
  Array.from({ length: Math.ceil((to - from) / DOTS - ROUNDING) }, (_, i) =>
    Math.min(to - 0.001, from + (i + 0.5) * DOTS),
  );

/**
 * The points of the boxes of a room's own that have no stone, on their faces towards +x and +z over
 * the floor and on their tops, that no other box, no floor edge and no slab covers.
 */
function bare(template: Template): string[] {
  const all = solid(template);
  const edges = template.pieces.filter(({ piece }) => piece === 'floor-edge');
  const slabs = template.pieces.filter(({ piece }) => piece.startsWith('floor-slab'));
  const within = (box: RoomBox, { x, y, z }: Place): boolean =>
    covers(box, x, z) && y >= bottom(box) && y <= top(box);
  const slabbed = ({ x, y, z }: Place, near: number): boolean =>
    slabs.some(
      ({ position }) =>
        Math.abs(x - position.x) <= 1 &&
        Math.abs(z - position.z) <= 1 &&
        Math.abs(position.y - y) <= near,
    );
  const found: string[] = [];
  for (const own of template.boxes) {
    if (own.stone !== 'none' || top(own) <= ROUNDING) continue;
    const others = all.filter((box) => JSON.stringify(box) !== JSON.stringify(own));
    const { centre, size } = own;
    // In the footprint: what reaches past it lies under the border of a neighbour.
    const length = extent(template);
    const [x0, x1] = [Math.max(0, centre.x - size.x / 2), centre.x + size.x / 2];
    const [z0, z1] = [Math.max(0, centre.z - size.z / 2), centre.z + size.z / 2];
    const low = Math.max(0, bottom(own));
    const side = (place: Place, axis: 'x' | 'z'): void => {
      if (others.some((box) => within(box, place))) return;
      if (edges.some((edge) => edge.turn === FACING[axis] && edged(edge, place))) return;
      // At the very top, the ends of the slabs stand past the face.
      if (!slabbed(place, 0.02)) found.push(JSON.stringify(place));
    };
    for (const y of dots(low, top(own))) {
      for (const z of dots(z0, z1)) side({ x: x1 - 0.001, y, z }, 'x');
      for (const x of dots(x0, x1)) side({ x, y, z: z1 - 0.001 }, 'z');
    }
    for (const x of dots(x0, Math.min(x1, length.x))) {
      for (const z of dots(z0, Math.min(z1, length.z))) {
        const place = { x, y: top(own), z };
        const covered =
          others.some((box) => covers(box, x, z) && top(box) >= top(own)) ||
          edges.some((edge) => edged(edge, place)) ||
          slabbed(place, 0.05);
        if (!covered) found.push(JSON.stringify(place));
      }
    }
  }
  return found;
}

/** Where the floor of a storey that lies over `rise` more of them would begin, from below. */
const underside = (rise: number): number => (rise + 1) * storey + DEEPEST;

/** How high the head of the tallest body comes, wherever it walks in a template. */
function headOf(template: Template): number {
  const world = new FakeWorld(solid(template));
  const from = template.sockets.map((socket) => inside(template, socket));
  return Math.max(...walkedFrom(world, TALLEST, from).map(({ y }) => y)) + TALLEST.height;
}

/** How far in front of a doorway's wall its lane is kept free, in metres from the border. */
const INTO = 2.45;
/** How far a thread may end from the stone that holds it, in metres. */
const HELD = 0.05;

interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** A quarter turn, as a room turns a piece (`world/pieces.ts`). */
const turned = (turn: RoomPiece['turn'], x: number, z: number): [number, number] =>
  turn === 90 ? [-z, x] : turn === 180 ? [-x, -z] : turn === 270 ? [z, -x] : [x, z];

/**
 * The corners of the triangles of a cobweb where it hangs, each with where it is in the model: a
 * web opens towards +x and +z from its corner, `REACH` before its middle.
 */
function vertices({ piece, position, turn }: RoomPiece): { local: Point; at: Point }[] {
  const built = BUILT.find(({ id }) => id === piece);
  if (!built) throw new Error(`No model is built of '${piece}'`);
  return [...buildPiece(built).parts.values()].flatMap(({ positions }) =>
    positions.map(([x, y, z]) => {
      const [tx, tz] = turned(turn, x, z);
      return {
        local: { x, y, z },
        at: { x: position.x + tx, y: position.y + y, z: position.z + tz },
      };
    }),
  );
}

/** The box about these points. */
function boundsOf(points: readonly Point[]): RoomBox {
  const along = (axis: 'x' | 'y' | 'z'): [number, number] => {
    const all = points.map((point) => point[axis]);
    return [(Math.min(...all) + Math.max(...all)) / 2, Math.max(...all) - Math.min(...all)];
  };
  const [[x, width], [y, height], [z, depth]] = [along('x'), along('y'), along('z')];
  return { stone: 'none', centre: { x, y, z }, size: { x: width, y: height, z: depth } };
}

/** How far a point is from a box: 0 inside it. */
function apart({ centre, size }: RoomBox, point: Point): number {
  return Math.hypot(
    ...(['x', 'y', 'z'] as const).map((axis) =>
      Math.max(0, Math.abs(point[axis] - centre[axis]) - size[axis] / 2),
    ),
  );
}

/**
 * What can hold a cobweb, each with its boxes: the pieces of a template that stand whichever
 * sockets are joined, and its own boxes, which are the walls of a pit.
 */
const holders = (template: Template): { name: string; boxes: readonly RoomBox[] }[] => [
  ...template.pieces.map((placed) => ({
    name: placed.piece,
    boxes: solid({ ...template, boxes: [], pieces: [placed] }),
  })),
  ...template.boxes.map((box) => ({ name: 'stone', boxes: [box] })),
];

/** The two faces that a cobweb hangs from, by the vertices of its model that lie on them. */
const legs = (web: RoomPiece): Point[][] =>
  (['x', 'z'] as const).map((axis) =>
    vertices(web)
      .filter(({ local }) => local[axis] <= -REACH + 0.005)
      .map(({ at }) => at),
  );

/** The web that hangs across a corner. Every other hangs overhead from one stone to another. */
const CORNER_WEB = 'cobweb-corner';
const inCorners = ({ dressing }: Template): RoomPiece[] =>
  dressing.cobwebs.filter(({ piece }) => piece === CORNER_WEB);
const overhead = ({ dressing }: Template): RoomPiece[] =>
  dressing.cobwebs.filter(({ piece }) => piece !== CORNER_WEB);

/** How low a web that hangs overhead may come over its floor: over the tallest body. */
const OVERHEAD = 2.15;
/** How far to the side of a fire a web overhead keeps, at the least, in the floor plan, in metres. */
const FROM_A_FIRE = 1;

/** The two ends of a web overhead, which runs along z in its model: the vertices at each. */
function ends(web: RoomPiece): Point[][] {
  const all = vertices(web);
  const half = Math.max(...all.map(({ local }) => Math.abs(local.z)));
  return [-1, 1].map((side) =>
    all.filter(({ local }) => side * local.z >= half - 0.02).map(({ at }) => at),
  );
}

/** How far a place of the floor plan is from what a web covers of it. */
function aside(web: RoomPiece, { x, z }: { x: number; z: number }): number {
  const { centre, size } = boundsOf(vertices(web).map(({ at }) => at));
  return Math.hypot(
    Math.max(0, Math.abs(x - centre.x) - size.x / 2),
    Math.max(0, Math.abs(z - centre.z) - size.z / 2),
  );
}

/** How high the floor is under the middle of a cobweb. */
function floorOf(template: Template, web: RoomPiece): number {
  const { centre } = boundsOf(vertices(web).map(({ at }) => at));
  return ground(column(floorsUnder(template), centre.x, centre.z), centre.y - storey / 2);
}

it('hangs webs overhead in the nave and the crypt hall', () => {
  const found = Object.values(TEMPLATES).flatMap((template) =>
    overhead(template).map(({ piece }) => `${template.id} ${piece}`),
  );

  expect(found.sort()).toEqual([
    'crypt-hall cobweb-span',
    'nave cobweb-piers',
    'nave cobweb-span',
    'nave cobweb-span',
  ]);
});

// With each of its piles standing too: what of a pile is its own is in `piles.test.ts`.
describe.each([...templates, ...PILED])('the template $name', (template) => {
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

  // The generator takes the doorway of a join from its socket towards −x or −z.
  it('states a doorway at every socket towards −x or −z, and at no other', () => {
    for (const { side, cell: place, doorway } of sockets) {
      expect(doorway !== null, `${side} ${String(place)}`).toBe(side.startsWith('-'));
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

  // A contact that only a plug covers is a slit once its socket is joined.
  it('has boxes that overlap by 5 cm or more where they meet, whichever plugs are in', () => {
    const found = choices(sockets).flatMap((plugged) =>
      loosePairs(solid(template, plugged)).map(
        (pair) => `${plugged.map(({ side }) => side).join()}: ${pair}`,
      ),
    );

    expect(found).toEqual([]);
  });

  it('leaves no lane that is too narrow for the brute and open to others', () => {
    expect(narrowLanes(template)).toEqual([]);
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
    // Finer where there is a stair: on a tread the largest body has only 4 cm to spare.
    const from = walk(template, solid(template), template.pieces.some(isFlight) ? 0.02 : GRID);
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

  // The boxes of templates that are stacked stay 5 cm apart, wherever they lie.
  it('has no box below its foot, or too near the floor above', () => {
    const boxes = solid(template, template.sockets);

    expect(Math.min(...boxes.map(bottom))).toBeGreaterThanOrEqual(DEEPEST - ROUNDING);
    expect(Math.max(...boxes.map(top))).toBeLessThanOrEqual(
      (rise + 1) * storey - HEADROOM + ROUNDING,
    );
  });

  // A fire stands in a bowl, which shades the floor around it: the flame is high enough that one who
  // stands at it does not stand in the dark.
  it.runIf(template.lights.some(({ lit }) => lit))(
    'lights the floor beside its own fire, with its own boxes alone',
    () => {
      const boxes = closed(template);
      const sim = createSim({
        seed: 1,
        world: new FakeWorld(boxes),
        lights: template.lights
          .filter(({ lit }) => lit)
          .map(({ source, position, towards }) => ({
            source: entry(LIGHT_SOURCES, source),
            position,
            towards,
          })),
      });
      const [{ position: fire } = expect.fail()] = template.lights.filter(({ lit }) => lit);
      const floors = floorsUnder(template);
      // The floor that the fire stands on, a dais where it has one.
      const its = ground(column(floors, fire.x, fire.z), fire.y);
      const floorAt = (x: number, z: number): number => ground(column(floors, x, z), its);
      const around = [
        [BESIDE, 0],
        [-BESIDE, 0],
        [0, BESIDE],
        [0, -BESIDE],
      ]
        .map(([x = 0, z = 0]) => ({ x: fire.x + x, z: fire.z + z }))
        // Where the floor is free and no higher than the fire's, and of its storey: no wall, nothing
        // that stands on it, and no pit.
        .filter(({ x, z }) => {
          const floor = floorAt(x, z);
          const there = column(boxes, x, z);
          return (
            its - floor < storey / 2 &&
            floor <= its &&
            floor === ground(there, floor) &&
            !inTheWay(there, floor, TALLEST.height)
          );
        })
        .map(({ x, z }) => ({ x, y: floorAt(x, z) + SKIN, z }));

      expect(around.length).toBeGreaterThanOrEqual(3);
      for (const point of around) {
        expect(lightLevelAt(sim, point), JSON.stringify(point)).toBeGreaterThan(SEEN);
      }
    },
  );

  // A web can hang over any of them in a side room, and a blow reaches it by the floor under it.
  it.runIf(template.lights.some(({ lit }) => !lit))(
    'can have each of its dark lights kindled, on a floor or on a wall',
    () => {
      const boxes = solid(template, template.sockets);
      for (const { source, position, lit } of template.lights) {
        if (lit) continue;
        expect(entry(LIGHT_SOURCES, source).kindle, source).not.toBeNull();
        expect(groundAt(boxes, position, FLOOR_WIDTH), source).toBeDefined();
      }
    },
  );

  // What a fire stands on is the box under it that is wide enough (`floor.ts`): over treads or a
  // narrow box it would be drawn as coals alone.
  it.runIf(template.lights.some(({ mount }) => mount === 'none'))(
    'stands each fire on a floor that is wide enough to be taken for one',
    () => {
      const boxes = solid(template, template.sockets);
      for (const { position, mount } of template.lights) {
        if (mount !== 'none') continue;
        const bowl = template.pieces.find(
          ({ piece, position: at }) =>
            ['brazier', 'pyre-bed'].includes(piece) && at.x === position.x && at.z === position.z,
        );

        expect(groundAt(boxes, position, FLOOR_WIDTH)).toBe(bowl?.position.y);
      }
    },
  );

  // The camera sees the tops and the sides towards +x and +z of what rises over the floor, so they
  // have to be drawn: a box without a stone is a hole in the picture. A stair's landing is hidden by
  // its flights and its walls.
  it.runIf(template.kind === 'room')('draws every box of its own that rises over the floor', () => {
    expect(bare(template).slice(0, 5)).toEqual([]);
  });

  // After a fall from a rim nobody is left in a corner that he cannot walk out of.
  it.runIf(template.kind === 'room' && template.boxes.some((box) => top(box) > STEP))(
    'lets every body walk to every place where it has room',
    () => {
      const world = new FakeWorld(solid(template));
      const floors = floorsUnder(template);
      const hit = { fraction: 0, normalX: 0, normalZ: 0 };
      const at = ({ x, y, z }: Place): string => [x, z, Math.round(y * 1000)].join();
      for (const character of Object.values(CHARACTERS)) {
        // At whatever height: one who walks there may stand a little higher, on rubble.
        const walked = new Set(
          walkedFrom(
            world,
            character,
            sockets.map((socket) => inside(template, socket)),
          ).map(at),
        );
        const body = { radius: character.radius + CLEARANCE, height: character.height };
        const lost: string[] = [];
        for (let i = 1; i < length.x * 10; i++) {
          for (let j = 1; j < length.z * 10; j++) {
            const [x, z] = [i / 10, j / 10];
            for (const y of floorsAt(floors, x, z)) {
              const place = { x, y, z };
              const stands = { y: 0 };
              if (world.sweep(body, place, place, hit)) continue;
              if (footingAt(world, character.radius, place, y, stands) !== 'ground') continue;
              // At the border between two treads one stands on the higher.
              if (Math.abs(stands.y - y) > ROUNDING) continue;
              if (!walked.has(at(place))) lost.push(placeKey(place));
            }
          }
        }

        expect(lost.slice(0, 5), character.id).toEqual([]);
      }
    },
  );

  // docs/milestones/m4-rooms.md, section 3.7.
  it('has no light without a shadow, one lit at the most and two unlit', () => {
    const { lights } = template;

    for (const { source } of lights) {
      expect(entry(LIGHT_SOURCES, source).castsShadows, source).toBe(true);
    }
    expect(lights.filter(({ lit }) => lit).length).toBeLessThanOrEqual(1);
    expect(lights.filter(({ lit }) => !lit).length).toBeLessThanOrEqual(2);
  });

  // One who stands at his post, starts there or lies there is not burned, nor one whose body is as
  // wide as the widest and who stands beside him.
  it('states pyres in halls, in the place of a lit brazier, and far from every mark', () => {
    const { roles, lights, pieces, marks, dressing } = template;
    const burns = entry(LIGHT_SOURCES, 'pyre').burns ?? expect.fail();
    for (const { instead, light, piece } of dressing.pyres) {
      const { x, y, z } = light.position;

      expect(roles).toEqual(['hall']);
      expect(lights[instead.light]?.lit).toBe(true);
      expect(['brazier', 'pyre-bed']).toContain(pieces[instead.piece]?.piece);
      expect([light.source, light.lit, piece.piece]).toEqual(['pyre', true, 'pyre-bed']);
      expect([piece.position.x, piece.position.z]).toEqual([x, z]);
      const near = marks.filter(
        ({ position: at }) =>
          Math.abs(at.y - y) < storey &&
          Math.hypot(at.x - x, at.z - z) < reachOf(burns, LARGEST.radius) + LARGEST.radius,
      );
      expect(near).toEqual([]);
    }
  });

  // The generator draws which of them stand, and the picture cannot shade them.
  it('states glows that cast no shadow and lie 0.4 m or lower, on a free place of the floor', () => {
    const { glows } = template.dressing;
    const boxes = closed(template);
    for (const { source, position, lit, mount, towards, carriedBy } of glows) {
      const { x, y, z } = position;
      const { castsShadows } = entry(LIGHT_SOURCES, source);

      expect({ castsShadows, lit, mount, towards, carriedBy }, source).toEqual({
        castsShadows: false,
        lit: true,
        mount: 'none',
        towards: null,
        carriedBy: null,
      });
      // The floor of a storey that it stands on, and no higher over it than 0.4 m.
      const floor = ground(column(floorsUnder(template), x, z), y);
      expect(floor % storey, source).toBe(0);
      expect(y - floor, source).toBeLessThanOrEqual(0.4);
      expect(ground(column(boxes, x, z), y), source).toBe(floor);
      expect(
        column(boxes, x, z).filter((box) => bottom(box) <= y && top(box) >= y),
        source,
      ).toEqual([]);
    }
  });

  // Each alone, with every socket open and with every one plugged: a dungeon has any of those.
  it('states no glow that shines through a box of its own', () => {
    const found = template.dressing.glows.flatMap((glow) =>
      [[], template.sockets].flatMap((plugged) =>
        shiningThrough(roomOf(template, plugged, [glow])).map(() =>
          [glow.source, glow.position.x, glow.position.z, plugged.length].join(),
        ),
      ),
    );

    expect(found).toEqual([]);
  });

  // The halls and the side rooms have some. The start stays dark, and a way between two rooms.
  it('states glows where it is a hall or a side room, and none in an entrance or between rooms', () => {
    const { kind, roles, dressing } = template;
    const sources = dressing.glows.map(({ source }) => source);

    if (roles.includes('hall') || roles.includes('side')) expect(sources).toContain('fungus');
    if (roles.includes('entrance') || kind !== 'room') expect(sources).toEqual([]);
  });

  // A shaft is daylight from above. A passage and a stair are too narrow for one, and so is a room of
  // one cell's width. The start stays dark.
  it('states shafts in a room of one storey that has space for one, but for the entrance', () => {
    const { kind, roles, rise, cells, dressing } = template;
    const space = Math.min(cells.x, cells.z) * KIND.cell > 2 * (WALL + FROM_WALLS);
    const takes = kind === 'room' && rise === 0 && !roles.includes('entrance') && space;

    expect(dressing.shafts.length > 0).toBe(takes);
  });

  it('states shafts that fall 0.4 m aside from high up, 2 m or more from every wall', () => {
    const boxes = closed(template);
    const inside = (size: number, at: number): boolean =>
      at >= WALL + FROM_WALLS - ROUNDING && at <= size - WALL - FROM_WALLS + ROUNDING;
    for (const { source, position, towards, lit, mount, carriedBy } of template.dressing.shafts) {
      expect({ source, lit, mount, carriedBy }).toEqual({
        source: 'shaft',
        lit: true,
        mount: 'none',
        carriedBy: null,
      });
      const aim = towards ?? expect.fail('a shaft aims at the floor');
      expect(position.y).toBe(SHAFT_HEIGHT);
      expect(aim.y).toBe(0);
      expect(Math.hypot(aim.x - position.x, aim.z - position.z)).toBeCloseTo(0.4);
      for (const { x, z } of [position, aim]) {
        expect(inside(template.cells.x * KIND.cell, x), `x ${String(x)}`).toBe(true);
        expect(inside(template.cells.z * KIND.cell, z), `z ${String(z)}`).toBe(true);
        // Nothing stands on the floor there.
        expect(column(boxes, x, z).filter((box) => top(box) > HELD)).toEqual([]);
      }
      // The generator asks of one cell whether the sky is over it.
      const cellOf = ({ x, z }: { x: number; z: number }): number[] =>
        [x, z].map((at) => Math.floor(at / KIND.cell));
      expect(cellOf(aim)).toEqual(cellOf(position));
    }
  });

  it('lights the floor where each shaft falls, whichever sockets are plugged', () => {
    for (const shaft of template.dressing.shafts) {
      const aim = shaft.towards ?? expect.fail('a shaft aims at the floor');
      for (const plugged of [[], template.sockets]) {
        const world = new FakeWorld(solid(template, plugged));
        const added = addedBy(roomOf(template, plugged, [shaft]), 0, world);

        expect(added({ ...aim, y: JUST_ABOVE })).toBeGreaterThan(0.4);
      }
    }
  });

  // A dungeon draws which of them hang (`dressing` of its kind). They are drawn and no more.
  it('states cobwebs in rooms alone, which add no box to it', () => {
    const { cobwebs } = template.dressing;
    if (template.kind !== 'room') expect(cobwebs).toEqual([]);

    for (const { piece } of cobwebs) {
      expect(piece).toMatch(/^cobweb-/);
      expect(entry(PIECES, piece).boxes).toEqual([]);
    }
    expect(
      boxesOf(roomOf({ ...template, pieces: [...template.pieces, ...cobwebs] }), PIECES, BURNABLES),
    ).toEqual(solid(template));
  });

  it('hangs each cobweb in a corner high over its floor, ending at 2.65 m or lower', () => {
    for (const web of inCorners(template)) {
      const floor = floorOf(template, web);
      const heights = vertices(web).map(({ at }) => at.y - floor);

      expect(floor % storey, JSON.stringify(web)).toBe(0);
      expect(Math.min(...heights), JSON.stringify(web)).toBeGreaterThan(1.3);
      expect(Math.max(...heights), JSON.stringify(web)).toBeLessThanOrEqual(2.65);
    }
  });

  // With every plug out: what only a plug holds would hang in the air once its socket is joined.
  it('hangs each cobweb in a corner on two walls, or on a wall and a pier, that always stand', () => {
    for (const web of inCorners(template)) {
      const found = legs(web).map((ends) => {
        const names = ends.map(
          (end) =>
            holders(template).find(({ boxes }) => boxes.some((box) => apart(box, end) <= HELD))
              ?.name ?? 'air',
        );
        expect(ends.length, JSON.stringify(web)).toBeGreaterThan(0);
        for (const name of names) {
          expect(name, JSON.stringify(web)).toMatch(/^(storey-|pier-|stone$)/);
        }
        return names;
      });

      expect(
        found.some((names) => names.every((name) => !name.startsWith('pier-'))),
        JSON.stringify(web),
      ).toBe(true);
    }
  });

  it('hangs no cobweb in a doorway or the lane before it', () => {
    const length = extent(template);
    for (const web of template.dressing.cobwebs) {
      const bounds = boundsOf(vertices(web).map(({ at }) => at));
      const floor = floorOf(template, web);
      for (const { side, cell: place, storey: level } of sockets) {
        if (level * storey !== floor) continue;
        const along = acrossX(side) ? 'z' : 'x';
        const across = acrossX(side) ? 'x' : 'z';
        const border = side.startsWith('-') ? 0 : length[across];
        const inWay =
          Math.abs(bounds.centre[along] - (place + 0.5) * cell) <
            (bounds.size[along] + DOORWAY) / 2 &&
          Math.abs(bounds.centre[across] - border) < bounds.size[across] / 2 + INTO;

        expect(inWay, `${JSON.stringify(web)} at ${side} ${String(place)}`).toBe(false);
      }
    }
  });

  // The wall fades where it hides somebody and is cut with its room (`render/cut.ts`): a web that
  // stayed would hang in the dark.
  it('draws no more of a cobweb than of what holds either end of it', () => {
    const held = holders(template);
    const things = held.map(({ boxes }): Thing => ({
      boxes,
      floor: 0,
      area: 0,
      door: false,
      setOpacity: () => undefined,
    }));
    for (const web of template.dressing.cobwebs) {
      const hung: Thing = {
        boxes: [boundsOf(vertices(web).map(({ at }) => at))],
        floor: 0,
        area: 0,
        door: false,
        hung: true,
        setOpacity: () => undefined,
      };
      const walls = withWalls([...things, hung]).at(-1)?.standsIn ?? [];

      for (const end of (web.piece === CORNER_WEB ? legs(web) : ends(web)).flat()) {
        expect(
          walls.some((place) => held[place]?.boxes.some((box) => apart(box, end) <= HELD)),
          JSON.stringify({ web, end }),
        ).toBe(true);
      }
    }
  });

  // A dungeon draws them in the order of the list, all its rooms from one stream.
  it('lists the webs in corners before those that hang overhead', () => {
    const { cobwebs } = template.dressing;

    expect(cobwebs).toEqual([...inCorners(template), ...overhead(template)]);
  });

  // The cut takes what begins `cut.above` over the feet for a thing of the storey above.
  it('hangs each web overhead over the tallest head, and ends it at 2.65 m or lower', () => {
    for (const web of overhead(template)) {
      const floor = floorOf(template, web);
      const heights = vertices(web).map(({ at }) => at.y - floor);

      expect(floor % storey, JSON.stringify(web)).toBe(0);
      expect(OVERHEAD).toBeGreaterThan(TALLEST.height);
      expect(Math.min(...heights), JSON.stringify(web)).toBeGreaterThanOrEqual(OVERHEAD);
      expect(Math.min(...heights), JSON.stringify(web)).toBeLessThan(ABOVE);
      expect(Math.max(...heights), JSON.stringify(web)).toBeLessThanOrEqual(2.65);
    }
  });

  it('hangs each web overhead by both its ends on stone that always stands', () => {
    for (const web of overhead(template)) {
      for (const end of ends(web)) {
        expect(end.length, JSON.stringify(web)).toBeGreaterThan(0);
        for (const point of end) {
          const name = holders(template).find(({ boxes }) =>
            boxes.some((box) => apart(box, point) <= HELD),
          )?.name;

          expect(name ?? 'air', JSON.stringify({ web, point })).toMatch(/^(storey-|pier-|stone$)/);
        }
      }
    }
  });

  it('hangs no web overhead over a fire', () => {
    const fires = [
      ...template.lights
        .filter(({ source }) => source === 'brazier' || source === 'torch')
        .map((light) => light.position),
      ...template.dressing.pyres.map(({ light }) => light.position),
    ];
    for (const web of overhead(template)) {
      for (const fire of fires) {
        expect(aside(web, fire), JSON.stringify({ web, fire })).toBeGreaterThanOrEqual(FROM_A_FIRE);
      }
    }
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
    expect(heightOfCorner(template), 'the corner').toBeLessThanOrEqual(LOW + ROUNDING);
  });

  it('keeps the head of the tallest body under a floor that could lie over it', () => {
    expect(headOf(template)).toBeLessThan(underside(rise));
  });

  it('has the marks of its kind and roles', () => {
    const count = (mark: string): number => marks.filter((each) => each.mark === mark).length;
    const { kind, roles } = template;

    expect(roles.length > 0).toBe(kind === 'room');
    // A second storey is for a stair, or for a room that is too high for one.
    expect(rise).toBe(kind === 'stair' || headOf(template) >= underside(0) ? 1 : 0);
    if (kind === 'room') expect(count('middle')).toBe(1);
    expect(count('start')).toBe(roles.includes('entrance') ? 1 : 0);
    expect(count('exit')).toBe(roles.includes('exit') ? 1 : 0);
    expect(count('treasure') > 0).toBe(roles.includes('side'));
    expect(count('find')).toBe(roles.includes('side') ? 4 : 0);
  });

  // A potion, an elixir, an axe and a flask of oil can lie in one side room: the hand takes the
  // nearest to the aim.
  it('has its marks `find` 1 m or more apart', () => {
    const finds = marks.filter(({ mark }) => mark === 'find').map(({ position }) => position);
    const gaps = finds.flatMap((a, i) =>
      finds.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)),
    );

    expect(gaps.filter((gap) => gap < 1 - ROUNDING)).toEqual([]);
  });

  // Else one who stands at the reliquary takes what lies there, where his cursor rests off it.
  it('has no mark `find` within reach of one who stands at a treasure', () => {
    const of = (mark: string) => marks.filter((each) => each.mark === mark);
    const gaps = of('treasure').flatMap(({ position: a }) =>
      of('find').map(({ position: b }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)),
    );

    expect(gaps.filter((gap) => gap <= entry(COMBAT_RULES, 'rules').hand.reach)).toEqual([]);
  });
});

/** How far a point on the floor is from the outline of a box seen from above; 0 inside it. */
function distance({ centre, size }: RoomBox, x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x - centre.x) - size.x / 2);
  const dz = Math.max(0, Math.abs(z - centre.z) - size.z / 2);
  return Math.sqrt(dx * dx + dz * dz);
}

/** The boxes of a template by what holds them: its own, and those of each plug. */
const parts = (template: Template): readonly (readonly RoomBox[])[] => [
  solid(template),
  ...template.sockets.map((socket) => solid({ ...template, boxes: [], pieces: [] }, [socket])),
];

describe('a template with more than its floor', () => {
  it.each(Object.entries(STOOD))('%s can be stood on at these heights', (id, heights) => {
    const template = entry(TEMPLATES, id);
    const world = new FakeWorld(solid(template));
    for (const character of Object.values(CHARACTERS)) {
      const walked = walkedFrom(
        world,
        character,
        template.sockets.map((socket) => inside(template, socket)),
      );

      expect(heightsOf(walked), character.id).toEqual(heights);
    }
  });
});

// The grate across it (docs/milestones/m4-filling.md, "The well").
describe('the well of the exit hall', () => {
  const template = entry(TEMPLATES, 'crypt-exit');
  const world = new FakeWorld(solid(template));
  /** Between the inner faces of the walls of its head, and behind the grate. */
  const inWell = ({ x, z }: Place): boolean => Math.abs(x - 3.5) < 0.7 && z > 0.9 && z < 2.88;
  const mark = template.marks.find(({ mark }) => mark === 'exit')?.position;

  it.each(Object.values(CHARACTERS))(
    'keeps the $id out, which comes to the mark from every socket',
    (body) => {
      const walked = walkedFrom(
        world,
        body,
        template.sockets.map((socket) => inside(template, socket)),
      );

      expect(walked.filter(inWell)).toEqual([]);
      const near = walked.filter(
        ({ x, z }) => mark && Math.abs(x - mark.x) < 0.2 && Math.abs(z - mark.z) < 0.2,
      );
      expect(near.length).toBeGreaterThan(0);
    },
  );
});

describe('two templates side by side', () => {
  // A pair of boxes is asked about with as few plugs in as holds them: those that they are of. Any
  // other plug could only cover what they share, and its socket may be joined.
  it('meet in no pair of boxes by less than 5 cm, and leave no slit narrower', () => {
    const found = new Set<string>();
    for (const a of templates) {
      const own = parts(a);
      for (const b of templates) {
        const other = parts(b);
        for (const [x, y, z] of besides(a, b)) {
          const there = other.map((boxes) => boxes.map((box) => moved(box, x, y, z)));
          const held = (all: readonly (readonly RoomBox[])[], box: RoomBox) =>
            all.find((boxes, i) => i > 0 && boxes.includes(box)) ?? [];
          for (const [p, q] of loosePairsAcross(own.flat(), there.flat(), [])) {
            const covers = [
              ...(own[0] ?? []),
              ...(there[0] ?? []),
              ...held(own, p),
              ...held(there, q),
            ];
            if (loosePairsAcross([p], [q], covers).length > 0) {
              found.add(`${a.id}, then ${b.id} at ${[x, y, z].join()}`);
            }
          }
        }
      }
    }

    expect([...found]).toEqual([]);
  });
});

/** Every shift along one side at which `b` shares a cell with `a`. */
const shifts = (a: number, b: number): number[] => range(1 - b, a - 1);

// Boxes that touch are a loose pair, and a box of the floor above must not reach into a wall below.
describe('two templates one over the other', () => {
  it('stand 5 cm clear of each other, wherever the upper one lies', () => {
    const found = new Set<string>();
    for (const a of templates) {
      const own = solid(a, a.sockets);
      for (const b of templates) {
        const other = solid(b, b.sockets);
        for (const x of shifts(a.cells.x, b.cells.x)) {
          for (const z of shifts(a.cells.z, b.cells.z)) {
            const there = other.map((box) => moved(box, x * cell, (a.rise + 1) * storey, z * cell));
            if (own.some((low) => there.some((high) => depth(low, high) > -0.05 + ROUNDING))) {
              found.add(`${b.id} over ${a.id} at ${[x, z].join()}`);
            }
          }
        }
      }
    }

    expect([...found]).toEqual([]);
  });
});

describe('the height of a side towards the camera', () => {
  // Two piers before a full wall: their tops are no floor.
  it('is taken from the floor, not from what stands before the wall', () => {
    const hall = entry(TEMPLATES, 'crypt-hall');
    const { x, z } = extent(hall);
    const added: RoomPiece[] = [
      { piece: 'storey-wall-a', position: { x: x - 0.45, y: 0, z: z / 2 }, turn: 90 },
      { piece: 'pier-broken', position: { x: x - BAND - 0.2, y: 0, z: z / 2 - 0.5 }, turn: 0 },
      { piece: 'pier-broken', position: { x: x - BAND - 0.2, y: 0, z: z / 2 + 0.5 }, turn: 0 },
    ];
    const doctored = { ...hall, pieces: [...hall.pieces, ...added] };

    expect(heightOfSide(doctored, '+x')).toBeGreaterThan(LOW + ROUNDING);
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

  it.each(stairs)('$id has flights whose treads each stand on its foot', (template) => {
    const flights = template.pieces.filter(({ piece }) => piece.startsWith('stair-flight-'));
    const treads = solid({ ...template, boxes: [], pieces: flights });

    expect(treads).toHaveLength(24);
    expect(treads.filter((box) => bottom(box) > 0)).toEqual([]);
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
    const crossing = entry(TEMPLATES, 'crypt-crossing');

    expect(crossing.cells).toEqual({ x: 1, z: 1 });
    expect(crossing.sockets.map(({ side }) => side).sort()).toEqual(['+x', '+z', '-x', '-z']);
  });
});

describe('the kind of dungeon', () => {
  it.each(Object.values(DUNGEONS))('$id has no range that ends before it begins', (kind) => {
    for (const key of ['mainRooms', 'sideRooms', 'stairs', 'loops'] as const) {
      expect(kind[key].least, key).toBeLessThanOrEqual(kind[key].most);
    }
    for (const key of ['glows', 'shafts', 'pyres', 'burnables'] as const) {
      expect(kind.dressing[key].least, key).toBeLessThanOrEqual(kind.dressing[key].most);
    }
    expect(kind.stairs.least).toBeLessThan(kind.mainRooms.least);
  });

  // A group stands on the posts of its room and then on its middle (`fill.ts`).
  it.each(Object.values(DUNGEONS))(
    '$id puts no group into a room that has fewer stands than it',
    ({ fights }) => {
      const stands = (role: 'hall' | 'side'): number =>
        Math.min(
          ...templates
            .filter(({ roles }) => roles.includes(role))
            .map(
              ({ marks }) =>
                marks.filter(({ mark }) => mark === 'post' || mark === 'middle').length,
            ),
        );

      for (const group of [...fights.halls, fights.beforeExit]) {
        expect(group.length, JSON.stringify(group)).toBeLessThanOrEqual(stands('hall'));
      }
      for (const { group } of fights.side) {
        expect(group.length, JSON.stringify(group)).toBeLessThanOrEqual(stands('side'));
      }
    },
  );
});

// A dungeon's door catches by heat, and a pyre burns for ever. A doorway is a socket of the template on
// each side of it, so each template's own sockets say it for the next one too.
describe('the pyres and the doorways', () => {
  it('stand farther apart than heat reaches, on one storey', () => {
    const { heat, rise } = entry(COMBAT_RULES, 'rules').fire;
    const near = templates.flatMap(({ name, sockets, dressing }) =>
      dressing.pyres.flatMap(({ light: { position } }) =>
        sockets.flatMap(({ doorway }) => {
          if (!doorway) return [];
          const { centre, size } = doorway;
          const leaf = size.x < size.z ? { x: 0, z: size.z / 4 } : { x: size.x / 4, z: 0 };
          const apart = Math.min(
            ...[-1, 1].map((side) =>
              Math.hypot(
                position.x - centre.x - side * leaf.x,
                position.z - centre.z - side * leaf.z,
              ),
            ),
          );
          return apart <= heat && Math.abs(position.y - centre.y) <= rise ? [name] : [];
        }),
      ),
    );

    expect(near).toEqual([]);
  });
});
