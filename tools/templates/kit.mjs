// A template from its description (rooms.mjs): the floor, the walls, the corners, the plugs, the
// doorways and the slabs follow from its footprint and its sockets, and for a stair the landing,
// the flights and the walls that step with them (docs/milestones/m4-rooms.md, sections 3.1 to 3.4).
// A description may add boxes of its own, a dais, and, where it is no stair, name the modules of
// its walls that differ. A room of two storeys may state a floor on storey 1 (decks.mjs) and the
// stairs up to it.

import { REACH } from '../assets/pieces/webs.mjs';
import { deckBoxes, deckEdges, deckRects, onRects, pitWalls } from './decks.mjs';
import { dressed } from './edges.mjs';
import { climbsOf, stairOf } from './stair.mjs';
import {
  cornersOf,
  fullModuleAt,
  MODULE,
  PROUD,
  moduleAt,
  modulesOf,
  round,
  SIDES,
  standing,
} from './walls.mjs';

/** How far the boxes reach past the footprint, and how deep the floor is. */
const OVER = 0.05;
const DEPTH = 0.3;
/**
 * The box of a doorway: as wide as a module, which leaves it overlapping the walls beside its
 * opening of 1.9 m by 5 cm, and as high as a wall of a storey, its foot with it. It stands in the
 * outer face of the wall, its middle `inside` the border, for it has to reach into the areas of
 * both rooms.
 */
const DOORWAY = { width: 2, height: 2.95, thick: 0.3, inside: 0.1 };
/** A slab of the floor is 2 m square. */
const SLAB = 2;
const SLABS = ['floor-slab-a', 'floor-slab-b', 'floor-slab-a', 'floor-slab-c', 'floor-slab-a'];
/**
 * The height of the flame of a brazier over the floor that it stands on, whose bowl shades the
 * floor around it: up to 1.1 m each way. And that of a torch on a wall, which hangs before its
 * face.
 */
const BRAZIER = 1.7;
const TORCH = 1.9;
const FROM_WALL = 0.35;
/** How high the light of a pyre is over its floor, as in the room `catacomb`. */
const PYRE = 1.6;
/**
 * The height of the light of each glow over the floor, in metres. A rune under 0.3 m lies flat on
 * its floor (`apps/game/src/scene/light-looks.ts`).
 */
const GLOWS = { fungus: 0.3, rune: 0.15 };
/** How high the light of a shaft of daylight hangs, and how far aside of it the floor it aims at. */
const SHAFT = 5.6;
const ASIDE = 0.4;
/**
 * How far a slab on a box of a room's own lies over the box's top, which is drawn: in one plane
 * with it the two would flicker. A slab's flags dip by 12 mm. And how far the slabs reach past the
 * box towards the camera: past a flush edge the box's lit top would show as a bright line.
 */
const ON_A_BOX = 0.015;
const LIP = 0.03;
/**
 * How far under the floor of storey 1 its slabs lie, for the highest tread of a stair reaches under
 * them. And how much further under one that is moved off the grid and overlaps its neighbour.
 */
const SUNK = 0.005;
const UNDER_NEXT = 0.015;
/** How far in from the border the face of a full wall lies. */
const FACE = MODULE + 0.5;

const socketName = ({ side, cell, storey }) => `${side} ${String(cell)}/${String(storey)}`;

/** What a description may say, and what each of what it lists may. */
const KNOWN = {
  description: [
    ...['id', 'kind', 'roles', 'cells', 'rise', 'sockets', 'stair'],
    ...['boxes', 'modules', 'things', 'braziers', 'torches', 'glows', 'shafts', 'cobwebs', 'open'],
    ...['marks', 'galleries', 'pit', 'climbs', 'pyre', 'piles', 'spans'],
  ],
  sockets: ['side', 'cell', 'storey'],
  boxes: ['from', 'to', 'top', 'stone', 'faced'],
  galleries: ['from', 'to'],
  pit: ['from', 'to'],
  climbs: ['top'],
  braziers: ['x', 'y', 'z', 'lit'],
  torches: ['side', 'at'],
};

/** A word that is misspelt, or that a stair does not take, would otherwise say nothing. */
function refuseUnknown(description) {
  const lists = ['sockets', 'boxes', 'braziers', 'torches', 'galleries', 'pit', 'climbs'].flatMap(
    (list) => [description[list] ?? []].flat().map((each) => [list, each]),
  );
  for (const [name, said] of [['description', description], ...lists]) {
    const unknown = Object.keys(said).filter((key) => !KNOWN[name].includes(key));
    if (unknown.length > 0) {
      throw new Error(`${String(description.id)} has an unknown ${unknown.join()} in its ${name}`);
    }
  }
  // The walls of a stair step with its treads: no module of them is another piece.
  if (description.stair && description.modules) {
    throw new Error(`${String(description.id)} is a stair, which takes no modules`);
  }
}

/**
 * Where the slabs of a room lie, a variant and a turn by the place of each. `placesAt` names every
 * place that a square has one at: none is a square without a slab.
 */
function slabsOf({ width, depth }, placesAt, open) {
  const slabs = [];
  const unmatched = new Set(open.map(String));
  for (let i = 0; i < width / SLAB; i++) {
    for (let j = 0; j < depth / SLAB; j++) {
      const [x, z] = [(i + 0.5) * SLAB, (j + 0.5) * SLAB];
      // A stair has slabs at both its levels, and two squares across.
      const places = placesAt(x, z);
      if (places.length === 0 || unmatched.delete(String([x, z]))) continue;
      const piece = SLABS[(i * 3 + j * 5) % SLABS.length];
      const turn = ((i * 3 + j * 7 + i * j) % 4) * 90;
      slabs.push(...places.map((place) => standing(piece, place, turn)));
    }
  }
  if (unmatched.size > 0) throw new Error(`No slab lies at ${[...unmatched].join(' and ')}`);
  return slabs;
}

/**
 * Where the slab of a square lies on the floor of these rectangles, at the height `y`, if it lies on
 * them at all. One that lies on them by half is moved off the grid to end with them, and lies a
 * little under its neighbour, which it overlaps.
 */
function squareOn(rects, x, z, y) {
  const quarter = SLAB / 4;
  const on = [-1, 1].flatMap((i) =>
    [-1, 1].map((j) => [i, j, onRects(rects, x + i * quarter, z + j * quarter)]),
  );
  const held = on.filter(([, , is]) => is);
  if (held.length === 0) return undefined;
  if (held.length === on.length) return { x, y, z };
  /** Which way the floor lies from the square along an axis: -1, 1 or both ways. */
  const way = (axis) => Math.sign(held.reduce((sum, each) => sum + each[axis], 0));
  return {
    x: x + (way(0) * SLAB) / 2,
    y: round(y - UNDER_NEXT),
    z: z + (way(1) * SLAB) / 2,
  };
}

/** A box of a room's own: from the floor's foot up to its top, over a rectangle of the plan. */
function ownBox({ from: [x0, z0], to: [x1, z1], top, stone }) {
  return {
    stone,
    centre: { x: round((x0 + x1) / 2), y: round((top - DEPTH) / 2), z: round((z0 + z1) / 2) },
    size: { x: round(x1 - x0), y: round(top + DEPTH), z: round(z1 - z0) },
  };
}

/**
 * Where the slab of a square lies on the highest box of a room's own under its middle, if there is
 * one: moved off the grid so that the last slabs end `LIP` past the box's sides towards +x and +z.
 */
function slabOn(boxes, x, z) {
  const [box] = boxes
    .filter(({ from, to }) => x > from[0] && x < to[0] && z > from[1] && z < to[1])
    .sort((a, b) => b.top - a.top);
  if (!box) return undefined;
  const short = (end) => Math.ceil(end / SLAB) * SLAB - end - LIP;
  return {
    x: x - Math.max(0, short(box.to[0])),
    y: box.top + ON_A_BOX,
    z: z - Math.max(0, short(box.to[1])),
  };
}

/** Which module of a side a plug takes, on which storey. */
const plugKey = (side, along, storey) => `${side} ${String(along)} ${String(storey)}`;

/**
 * The walls of a room's sides on storey 0 but for its plugs, a module of another piece where the
 * description names one: on a full wall alone, for a piece with a face has to look into the room.
 */
function wallsOf(size, plugs, modules) {
  const differs = new Map(modules.map(([side, at, piece]) => [`${side} ${at}`, piece]));
  const walls = Object.keys(SIDES).flatMap((side) =>
    modulesOf(side, size)
      .filter((s) => !plugs.has(plugKey(side, s, 0)))
      .map((s) => {
        const module = moduleAt(side, s, size);
        const piece = SIDES[side].full ? differs.get(`${side} ${s}`) : undefined;
        if (piece === undefined) return module;
        differs.delete(`${side} ${s}`);
        return { ...module, piece };
      }),
  );
  if (differs.size > 0) throw new Error(`No full wall stands at ${[...differs.keys()].join()}`);
  return walls;
}

/**
 * Under the floor round a pit, the walls of storey 0 are seen from outside alone, on the sides
 * towards the camera: full ones there, which close the solid up to that floor.
 */
function underPit(size, pit) {
  if (!pit) return undefined;
  const walls = ['+x', '+z'].flatMap((side) =>
    modulesOf(side, size).map((s) => fullModuleAt(side, s, size, 0)),
  );
  const corners = cornersOf(size).map(({ piece }) => ({ ...piece, piece: 'storey-corner' }));
  // The corner where x and z are least is seen from nowhere.
  return [...corners.slice(1), ...walls, ...pitWalls({ pit })];
}

/** How far a wall of storey 1 with no floor under it is let down, to stand on the wall below. */
const ONTO = 0.1;

const clamp = (at, low, high) => Math.min(high, Math.max(low, at));

/**
 * A wall of storey 1 as it is, where it stands on a floor for all its length. Else it stands `PROUD`
 * further in, and with no floor under any of it, let down onto the wall of storey 0. A corner block
 * keeps its place: a body falls right at the rim, and none comes as far as there.
 */
function carried(wall, decks, { width, depth }) {
  const { x, y, z } = wall.position;
  /** Whether a floor lies under each quarter of it, so far as it stands in the footprint. */
  const floored = [-0.5, 0.5].flatMap((i) =>
    [-0.5, 0.5].map((j) =>
      onRects(decks, clamp(x + i, 0.1, width - 0.1), clamp(z + j, 0.1, depth - 0.1)),
    ),
  );
  if (floored.every(Boolean)) return wall;
  /** Further in, where the wall stands at a border of the footprint along this axis. */
  const inwards = (at, length) => {
    if (wall.piece === 'storey-corner') return at;
    if (at < MODULE + 0.1) return round(at + PROUD);
    return at > length - MODULE - 0.1 ? round(at - PROUD) : at;
  };
  const down = floored.some(Boolean) ? y : round(y - ONTO);
  return { ...wall, position: { x: inwards(x, width), y: down, z: inwards(z, depth) } };
}

/**
 * The walls of storey 1 of a room that has a floor there: the full sides whole, for the hall is that
 * high, and a side towards the camera only where the floor reaches it.
 */
function upperWalls(size, plugs, decks, storey) {
  if (decks.length === 0) return [];
  const reaches = (side) =>
    decks.some(({ to: [x, z] }) => (side === '+x' ? x === size.width : z === size.depth));
  const stands = (side) => SIDES[side].full || reaches(side);
  const walls = Object.keys(SIDES)
    .filter(stands)
    .flatMap((side) =>
      modulesOf(side, size)
        .filter((s) => !plugs.has(plugKey(side, s, 1)))
        .map((s) => moduleAt(side, s, size, storey)),
    );
  const corners = cornersOf(size)
    .filter(({ low }) => !low || (stands('+x') && stands('+z')))
    .map(({ piece }) => ({ ...piece, position: { ...piece.position, y: storey } }));
  return [...corners, ...walls].map((wall) => carried(wall, decks, size));
}

/** The plug and the doorway of a socket, and the place along its side that they are at. */
function socketOf({ side, cell, storey = 0 }, size, kind) {
  const along = (cell + 0.5) * kind.cell;
  const y = storey * kind.storey;
  const { full } = SIDES[side];
  const acrossX = side.endsWith('x');
  const { width, height, thick, inside } = DOORWAY;
  // A socket that states one is towards −x or −z, where the border is at 0.
  const { x, z } = acrossX ? { x: inside, z: along } : { x: along, z: inside };
  return {
    side,
    cell,
    storey,
    along,
    socket: {
      side,
      cell,
      storey,
      plug: { boxes: [], pieces: [moduleAt(side, along, size, y)] },
      // Only a socket towards −x or −z states one, in the middle of its full wall.
      doorway: full
        ? {
            centre: { x: round(x), y: round(y - DEPTH + height / 2), z: round(z) },
            size: acrossX ? { x: thick, y: height, z: width } : { x: width, y: height, z: thick },
          }
        : null,
    },
  };
}

/** A torch on a full wall: on a module that no plug takes away. */
function torchAt({ side, at }, size, plugs) {
  if (!SIDES[side].full || !modulesOf(side, size).includes(at) || plugs.has(plugKey(side, at, 0))) {
    throw new Error(`No wall at ${side} ${String(at)} holds a torch`);
  }
  const out = FACE + FROM_WALL;
  return side === '-x' ? { x: out, y: TORCH, z: at } : { x: at, y: TORCH, z: out };
}

const light = (source, position, lit, mount) => ({
  source,
  position,
  lit,
  mount,
  towards: null,
  carriedBy: null,
});

/** A glow that may stand on a floor at the height `floor`. */
function glowAt([source, x, z, floor = 0]) {
  if (!Object.hasOwn(GLOWS, source)) throw new Error(`No glow is a ${String(source)}`);
  return light(source, { x, y: round(floor + GLOWS[source]), z }, true, 'none');
}

/** A shaft of daylight that may fall at x and z: its light is high up, and aims a little aside. */
function shaftAt([x, z]) {
  return {
    ...light('shaft', { x, y: SHAFT, z }, true, 'none'),
    towards: { x: round(x + ASIDE), y: 0, z },
  };
}

/** From the corner of a cobweb to its middle, by the turn that opens it (`world/pieces.ts`). */
const TO_MIDDLE = {
  0: [REACH, REACH],
  90: [-REACH, REACH],
  180: [-REACH, -REACH],
  270: [REACH, -REACH],
};

/**
 * A cobweb that may hang: where the two faces meet that hold it, the turn that opens it from there,
 * and the floor's height where it has one.
 */
function cobwebAt([x, z, turn = 0, floor = 0]) {
  if (!Object.hasOwn(TO_MIDDLE, turn)) throw new Error(`No cobweb is turned by ${String(turn)}`);
  const [across, along] = TO_MIDDLE[turn];
  return standing('cobweb-corner', { x: x + across, y: floor, z: z + along }, turn);
}

/** A web that may hang overhead: its piece, where its middle is, its turn and the floor's height. */
function spanAt([piece, x, z, turn = 0, floor = 0]) {
  return standing(piece, { x, y: floor, z }, turn);
}

/**
 * A pile of things that burn that may stand: each of its things its kind, x, z, a turn and the
 * floor's height where it has one.
 */
function pileAt(things) {
  return things.map(([kind, x, z, turn = 0, floor = 0]) => ({
    kind,
    position: { x, y: floor, z },
    turn,
  }));
}

/**
 * A pyre that may burn in the place of the lit brazier of a room, among these lights and pieces.
 * There is one fire in a room, so the candidate takes that one's place in both lists.
 */
function pyreAt([x, z, turn = 0, floor = 0], lights, pieces) {
  const lit = lights.findIndex((each) => each.lit);
  if (lit < 0) throw new Error('A pyre burns only in the place of a lit brazier');
  const { position } = lights[lit];
  return {
    instead: {
      light: lit,
      piece: pieces.findIndex(
        ({ piece, position: at }) =>
          piece === 'brazier' && at.x === position.x && at.z === position.z,
      ),
    },
    light: light('pyre', { x, y: round(floor + PYRE), z }, true, 'none'),
    piece: standing('pyre-bed', { x, y: floor, z }, turn),
  };
}

/**
 * The template of a description. `kind` is the kind of dungeon, for its cells and storeys, and
 * `pieces` are those of content/pieces/.
 */
export function templateOf(description, kind, pieces) {
  refuseUnknown(description);
  const {
    id,
    cells: [cellsX, cellsZ],
    rise = 0,
    roles = [],
    boxes = [],
    modules = [],
    things = [],
    braziers = [],
    torches = [],
    glows = [],
    shafts = [],
    cobwebs = [],
    open = [],
    marks = [],
    climbs = [],
    pit,
    pyre,
    piles = [],
    spans = [],
    stair,
  } = description;
  const size = { width: cellsX * kind.cell, depth: cellsZ * kind.cell };
  const sockets = description.sockets.map((socket) => socketOf(socket, size, kind));
  /** The modules that a plug takes: they are not the template's own. */
  const plugs = new Set(sockets.map(({ side, along, storey }) => plugKey(side, along, storey)));
  for (const each of sockets) {
    if (!modulesOf(each.side, size).includes(each.along)) {
      throw new Error(`${id} has no module for the socket ${socketName(each)}`);
    }
  }

  const floor = {
    stone: 'none',
    centre: { x: size.width / 2, y: -DEPTH / 2, z: size.depth / 2 },
    size: { x: round(size.width + 2 * OVER), y: DEPTH, z: round(size.depth + 2 * OVER) },
  };
  const decks = deckRects(description, size);
  const made = stair
    ? stairOf(description, size, { storey: kind.storey, pieces })
    : {
        boxes: deckBoxes(description, size, kind.storey),
        pieces: [
          ...(underPit(size, pit) ?? [
            ...cornersOf(size).map(({ piece }) => piece),
            ...wallsOf(size, plugs, modules),
          ]),
          ...upperWalls(size, plugs, decks, kind.storey),
          ...deckEdges(description, size, kind.storey),
          ...climbsOf(climbs, pieces),
          ...boxes.filter(({ faced }) => faced).flatMap(dressed),
        ],
        slabAt: () => 0,
      };
  /** Where the floor of storey 0 is: in a room round a pit, in the pit alone. */
  const ground = pit ? [pit] : [{ from: [0, 0], to: [size.width, size.depth] }];

  const stands = [
    ...made.pieces,
    ...things.map(([piece, x, z, turn = 0, y = 0]) => standing(piece, { x, y, z }, turn)),
    ...braziers.map(({ x, y, z }) => standing('brazier', { x, y, z })),
    ...slabsOf(
      size,
      // The floor under a box of the room's own is drawn too: the box may end short of the grid,
      // and a gap would show at its foot.
      (x, z) => {
        const y = made.slabAt(x, z);
        return [
          y === undefined ? undefined : squareOn(ground, x, z, y),
          squareOn(decks, x, z, kind.storey - SUNK),
          slabOn(boxes, x, z),
        ].filter(Boolean);
      },
      open,
    ),
  ];
  const lights = [
    ...braziers.map(({ x, y = 0, z, lit }) =>
      light('brazier', { x, y: round(y + BRAZIER), z }, lit, 'none'),
    ),
    ...torches.map((torch) => light('torch', torchAt(torch, size, plugs), false, 'wall')),
  ];

  return {
    id,
    kind: description.kind,
    roles,
    cells: { x: cellsX, z: cellsZ },
    rise,
    sockets: sockets.map(({ socket }) => socket),
    boxes: [floor, ...made.boxes, ...boxes.map(ownBox)],
    pieces: stands,
    lights,
    marks: marks.map(([mark, x, z, y = 0]) => ({ mark, position: { x, y, z } })),
    dressing: {
      glows: glows.map(glowAt),
      shafts: shafts.map(shaftAt),
      // Those in corners first. A dungeon draws them all from one stream, in this order, so one more
      // here changes which hang in the rooms after this one.
      cobwebs: [...cobwebs.map(cobwebAt), ...spans.map(spanAt)],
      pyres: pyre ? [pyreAt(pyre, lights, stands)] : [],
      burnables: piles.map(pileAt),
    },
  };
}
