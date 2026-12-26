// A template from its description (rooms.mjs): the floor, the walls, the corners, the plugs, the
// doorways and the slabs follow from its footprint and its sockets, and for a stair the landing,
// the flights and the walls that step with them (docs/milestones/m4-rooms.md, sections 3.1 to 3.4).
// A description may add boxes of its own, a dais, and, where it is no stair, name the modules of
// its walls that differ.

import { stairOf } from './stair.mjs';
import { cornersOf, MODULE, moduleAt, modulesOf, round, SIDES, standing } from './walls.mjs';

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
/**
 * How far a slab on a box of a room's own lies over the box's top, which is drawn: in one plane
 * with it the two would flicker. A slab's flags dip by 12 mm. And how far the slabs reach past the
 * box towards the camera: past a flush edge the box's lit top would show as a bright line.
 */
const ON_A_BOX = 0.015;
const LIP = 0.03;
/** How far in from the border the face of a full wall lies. */
const FACE = MODULE + 0.5;

const socketName = ({ side, cell, storey }) => `${side} ${String(cell)}/${String(storey)}`;

/** What a description may say, and what each of what it lists may. */
const KNOWN = {
  description: [
    ...['id', 'kind', 'roles', 'cells', 'rise', 'sockets', 'stair'],
    ...['boxes', 'modules', 'things', 'braziers', 'torches', 'open', 'marks'],
  ],
  sockets: ['side', 'cell', 'storey'],
  boxes: ['from', 'to', 'top', 'stone'],
  braziers: ['x', 'y', 'z', 'lit'],
  torches: ['side', 'at'],
};

/** A word that is misspelt, or that a stair does not take, would otherwise say nothing. */
function refuseUnknown(description) {
  const lists = ['sockets', 'boxes', 'braziers', 'torches'].flatMap((list) =>
    (description[list] ?? []).map((each) => [list, each]),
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

/**
 * The walls of a room's sides but for its plugs, a module of another piece where the description
 * names one: on a full wall alone, for a piece with a face has to look into the room.
 */
function wallsOf(size, plugs, modules) {
  const differs = new Map(modules.map(([side, at, piece]) => [`${side} ${at}`, piece]));
  const walls = Object.keys(SIDES).flatMap((side) =>
    modulesOf(side, size)
      .filter((s) => !plugs.has(`${side} ${s}`))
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
  if (!SIDES[side].full || !modulesOf(side, size).includes(at) || plugs.has(`${side} ${at}`)) {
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
    open = [],
    marks = [],
    stair,
  } = description;
  const size = { width: cellsX * kind.cell, depth: cellsZ * kind.cell };
  const sockets = description.sockets.map((socket) => socketOf(socket, size, kind));
  /** The modules that a plug takes: they are not the template's own. */
  const plugs = new Set(sockets.map(({ side, along }) => `${side} ${along}`));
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
  const made = stair
    ? stairOf(description, size, { storey: kind.storey, pieces })
    : {
        boxes: [],
        pieces: [...cornersOf(size).map(({ piece }) => piece), ...wallsOf(size, plugs, modules)],
        slabAt: () => 0,
      };

  return {
    id,
    kind: description.kind,
    roles,
    cells: { x: cellsX, z: cellsZ },
    rise,
    sockets: sockets.map(({ socket }) => socket),
    boxes: [floor, ...made.boxes, ...boxes.map(ownBox)],
    pieces: [
      ...made.pieces,
      ...things.map(([piece, x, z, turn = 0, y = 0]) => standing(piece, { x, y, z }, turn)),
      ...braziers.map(({ x, y, z }) => standing('brazier', { x, y, z })),
      ...slabsOf(
        size,
        // The floor under a box of the room's own is drawn too: the box may end short of the grid,
        // and a gap would show at its foot.
        (x, z) => {
          const y = made.slabAt(x, z);
          return [y === undefined ? undefined : { x, y, z }, slabOn(boxes, x, z)].filter(Boolean);
        },
        open,
      ),
    ],
    lights: [
      ...braziers.map(({ x, y = 0, z, lit }) =>
        light('brazier', { x, y: round(y + BRAZIER), z }, lit, 'none'),
      ),
      ...torches.map((torch) => light('torch', torchAt(torch, size, plugs), false, 'wall')),
    ],
    marks: marks.map(([mark, x, z, y = 0]) => ({ mark, position: { x, y, z } })),
  };
}
