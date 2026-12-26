// A template from its description (rooms.mjs): the floor, the walls, the corners, the plugs, the
// doorways and the slabs follow from its footprint and its sockets, and for a stair the landing, the
// flights and the walls that step with them (docs/milestones/m4-rooms.md, sections 3.1 to 3.4).

import { stairOf } from './stair.mjs';
import { cornersOf, MODULE, moduleAt, modulesOf, round, SIDES, standing } from './walls.mjs';

/** How far the boxes reach past the footprint, and how deep the floor is. */
const OVER = 0.05;
const DEPTH = 0.3;
/**
 * The box of a doorway: as wide as a module, which leaves it overlapping the walls beside its opening
 * of 1.9 m by 5 cm, and as high as a wall of a storey, its foot with it. It stands in the outer face
 * of the wall, its middle `inside` the border, for it has to reach into the areas of both rooms.
 */
const DOORWAY = { width: 2, height: 2.95, thick: 0.3, inside: 0.1 };
/** A slab of the floor is 2 m square. */
const SLAB = 2;
const SLABS = ['floor-slab-a', 'floor-slab-b', 'floor-slab-a', 'floor-slab-c', 'floor-slab-a'];
/**
 * The height of the flame of a brazier, whose bowl shades the floor around it: up to 1.1 m each way.
 * And that of a torch on a wall, which hangs before its face.
 */
const BRAZIER = 1.7;
const TORCH = 1.9;
const FROM_WALL = 0.35;
/** How far in from the border the face of a full wall lies. */
const FACE = MODULE + 0.5;

const socketName = ({ side, cell, storey }) => `${side} ${String(cell)}/${String(storey)}`;

/** What a description may say, and what each of what it lists may. */
const KNOWN = {
  description: [
    ...['id', 'kind', 'roles', 'cells', 'rise', 'sockets', 'stair'],
    ...['things', 'braziers', 'torches', 'open', 'marks'],
  ],
  sockets: ['side', 'cell', 'storey'],
  braziers: ['x', 'z', 'lit'],
  torches: ['side', 'at'],
};

/** A word that is misspelt would otherwise leave out what it was meant to say. */
function refuseUnknown(description) {
  const lists = ['sockets', 'braziers', 'torches'].flatMap((list) =>
    (description[list] ?? []).map((each) => [list, each]),
  );
  for (const [name, said] of [['description', description], ...lists]) {
    const unknown = Object.keys(said).filter((key) => !KNOWN[name].includes(key));
    if (unknown.length > 0) {
      throw new Error(`${String(description.id)} has an unknown ${unknown.join()} in its ${name}`);
    }
  }
}

/** Where the slabs of a room lie, a variant and a turn by the place of each. */
function slabsOf({ width, depth }, heightAt, open) {
  const slabs = [];
  const unmatched = new Set(open.map(String));
  for (let i = 0; i < width / SLAB; i++) {
    for (let j = 0; j < depth / SLAB; j++) {
      const [x, z] = [(i + 0.5) * SLAB, (j + 0.5) * SLAB];
      // A stair has slabs at both its levels, and two squares across.
      const y = heightAt(x, z);
      if (y === undefined || unmatched.delete(String([x, z]))) continue;
      const piece = SLABS[(i * 3 + j * 5) % SLABS.length];
      slabs.push(standing(piece, { x, y, z }, ((i * 3 + j * 7 + i * j) % 4) * 90));
    }
  }
  if (unmatched.size > 0) throw new Error(`No slab lies at ${[...unmatched].join(' and ')}`);
  return slabs;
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
        pieces: [
          ...cornersOf(size).map(({ piece }) => piece),
          ...Object.keys(SIDES).flatMap((side) =>
            modulesOf(side, size)
              .filter((s) => !plugs.has(`${side} ${s}`))
              .map((s) => moduleAt(side, s, size)),
          ),
        ],
        slabAt: () => 0,
      };

  return {
    id,
    kind: description.kind,
    roles,
    cells: { x: cellsX, z: cellsZ },
    rise,
    sockets: sockets.map(({ socket }) => socket),
    boxes: [floor, ...made.boxes],
    pieces: [
      ...made.pieces,
      ...things.map(([piece, x, z, turn = 0, y = 0]) => standing(piece, { x, y, z }, turn)),
      ...braziers.map(({ x, z }) => standing('brazier', { x, z })),
      ...slabsOf(size, made.slabAt, open),
    ],
    lights: [
      ...braziers.map(({ x, z, lit }) => light('brazier', { x, y: BRAZIER, z }, lit, 'none')),
      ...torches.map((torch) => light('torch', torchAt(torch, size, plugs), false, 'wall')),
    ],
    marks: marks.map(([mark, x, z, y = 0]) => ({ mark, position: { x, y, z } })),
  };
}
