// The walls of a template (docs/milestones/m4-rooms.md, section 3.2): 1 m thick from 5 cm outside
// the border, modules every 2 m along a side and a block in each corner. The sides towards −x and −z
// are full, those towards the camera are low.

/** How far in from the border of the footprint the middle of a module lies, in metres. */
export const MODULE = 0.45;
/**
 * How much further into the room a wall of storey 1 stands where it has no floor before it. With its
 * face in one plane with that of the wall under it, a body that comes down along it would touch the
 * top of the lower wall, and hang there in the air.
 */
export const PROUD = 0.02;
/** How far in the middle of a corner block lies, which is as wide as it is thick. */
const CORNER = 0.5;
/** A module is 2 m long, and so is the step from one to the next. */
const STEP = 2;

const FULL = ['storey-wall-a', 'storey-wall-b', 'storey-wall-c'];
const LOW = ['storey-low-a', 'storey-low-b'];

/**
 * The sides of a footprint of `width` (x) by `depth` (z), and how a wall on each stands: a full one
 * faces into the room, which a niche needs, and a low one faces either way.
 */
export const SIDES = {
  '-x': { full: true, turns: [270], place: (s) => ({ x: MODULE, z: s }) },
  '+x': { full: false, turns: [90, 270], place: (s, { width }) => ({ x: width - MODULE, z: s }) },
  '-z': { full: true, turns: [0], place: (s) => ({ x: s, z: MODULE }) },
  '+z': { full: false, turns: [0, 180], place: (s, { depth }) => ({ x: s, z: depth - MODULE }) },
};

/** How long a side is, in metres. */
export const lengthOf = (side, { width, depth }) => (side.endsWith('x') ? depth : width);

/** Where the modules of a side stand along it: every 2 m, between the two corner blocks. */
export const modulesOf = (side, size) =>
  Array.from({ length: lengthOf(side, size) / STEP - 1 }, (_, i) => (i + 1) * STEP);

/** One of a list, by the place: no chance is drawn, so two runs give the same. */
const of = (list, place) => list[place % list.length];

/**
 * A piece at a place. A coordinate is rounded, so that two sums of the same length give the same
 * number in the file.
 */
export const standing = (piece, { x, y = 0, z }, turn = 0) => ({
  piece,
  position: { x: round(x), y: round(y), z: round(z) },
  turn,
});

export const round = (value) => Math.round(value * 1e6) / 1e6;

/** The module of a side at `s` along it, from the floor at `y`: full or low, as the side is. */
export function moduleAt(side, s, size, y = 0) {
  const { full, turns, place } = SIDES[side];
  const at = s / STEP + Object.keys(SIDES).indexOf(side);
  return standing(of(full ? FULL : LOW, at), { ...place(s, size), y }, of(turns, s / STEP));
}

/** A full module that stands where a module of `side` does, whatever that side is. */
export const fullModuleAt = (side, s, size, y) => ({
  ...moduleAt(side, s, size, y),
  piece: of(FULL, s / STEP),
});

/** The corner blocks: the one where x and z are both most is low, the other three are full. */
export function cornersOf({ width, depth }) {
  const places = [
    { x: CORNER, z: CORNER, low: false },
    { x: width - CORNER, z: CORNER, low: false },
    { x: CORNER, z: depth - CORNER, low: false },
    { x: width - CORNER, z: depth - CORNER, low: true },
  ];
  return places.map(({ low, x, z }) => ({
    low,
    piece: standing(low ? 'storey-low-corner' : 'storey-corner', { x, z }),
  }));
}
