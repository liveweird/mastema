// What only a stair has (docs/milestones/m4-rooms.md, sections 3.1 and 3.2): the landing at its high
// end, its four flights, walls that step with the treads, and what fills the gap under them. A stair
// goes down towards +x or +z. Below, "along" is the way it goes down and "across" the other.

import { cornersOf, fullModuleAt, moduleAt, modulesOf, round, standing } from './walls.mjs';

const FLIGHTS = ['stair-flight-1', 'stair-flight-2', 'stair-flight-3', 'stair-flight-4'];
/** Where the landing ends and the highest tread begins, in metres along. */
const LANDING = 2;
/** By how much boxes that meet overlap. */
const MEET = 0.05;
/** A tread is one rise higher than the one before it. */
const RISE = 0.125;
/** The height of a low wall of a storey over where it stands, and of a full one. */
const LOW_TOP = 1;
const FULL_TOP = 2.65;
/** More than a body steps up, so that nobody gets from a tread onto a wall. */
const OVER_A_STEP = 0.375;
/** How far below where it stands a wall reaches. */
const FOOT = 0.3;
/** How far a fill stands behind the wall over it, or the two faces would lie in one plane. */
const RECESS = 0.03;

/** The first and the last along of a flight's boxes, from its own place. */
function reachOf({ boxes }) {
  return {
    from: Math.min(...boxes.map(({ centre, size }) => centre.x - size.x / 2)),
    to: Math.max(...boxes.map(({ centre, size }) => centre.x + size.x / 2)),
  };
}

/**
 * The flights of a stair whose highest tread begins at `high` along it, with its middle at `across`,
 * from the lowest, and where each tread lies along it.
 */
function flightsOf(pieces, high, across, alongX) {
  const placed = [...FLIGHTS].reverse().map((id) => {
    const piece = pieces[id];
    const { from, to } = reachOf(piece);
    const at = high - from;
    high = at + to - MEET;
    const position = alongX ? { x: at, z: across } : { x: across, z: at };
    const treads = piece.boxes.map(({ centre, size }) => ({
      from: at + centre.x - size.x / 2,
      to: at + centre.x + size.x / 2,
      top: centre.y + size.y / 2,
    }));
    return { standing: standing(id, position, alongX ? 0 : 90), treads };
  });
  return placed.reverse();
}

/** The floor over a stretch along the stair: its lowest and its highest, in metres. */
function floorsOf(treads, storey, from, to) {
  const at = (s) =>
    Math.max(
      0,
      s <= LANDING ? storey : 0,
      ...treads.filter((tread) => s >= tread.from && s <= tread.to).map(({ top }) => top),
    );
  const fine = 0.01;
  const heights = Array.from({ length: Math.round((to - from) / fine) }, (_, i) =>
    at(from + (i + 0.5) * fine),
  );
  return { lowest: Math.min(...heights), highest: Math.max(...heights) };
}

/**
 * The height that a full wall stands on: the lowest floor beside its module. Nothing is under it
 * that the camera sees, for the flights stand before it.
 */
const fullAt = (treads, storey, s) => floorsOf(treads, storey, s - 1, s + 1).lowest;

/**
 * The height that a low wall stands on: one tread above the lowest floor beside its module, and
 * higher where the highest floor beside it, past where it overlaps its neighbours, would leave it to
 * be stepped onto.
 */
function lowAt(treads, storey, s) {
  const { lowest } = floorsOf(treads, storey, s - 1, s + 1);
  const { highest } = floorsOf(treads, storey, s - 1 + MEET, s + 1 - MEET);
  return Math.max(lowest + RISE, highest + OVER_A_STEP - LOW_TOP);
}

/**
 * What stands under a low wall at height `y`, down to the floor: nothing where its own foot reaches
 * it, else a module of the side that ends inside that foot, or a full one where that would not do.
 */
function fillUnder(side, s, size, y) {
  const bottom = y - FOOT;
  if (bottom <= 0) return [];
  const behind = (piece) => {
    const { position } = piece;
    const axis = side.endsWith('x') ? 'x' : 'z';
    return { ...piece, position: { ...position, [axis]: round(position[axis] - RECESS) } };
  };
  // A full one stays under the top of the wall above it only where that is high enough.
  if (y + LOW_TOP >= FULL_TOP) return [behind(fullModuleAt(side, s, size, 0))];
  return [behind(moduleAt(side, s, size, Math.max(0, bottom + MEET - LOW_TOP)))];
}

/**
 * The flights of the stairs inside a room of two storeys, each from storey 0 up to storey 1 towards
 * −x: `top` is where its highest tread begins along x, and its middle along z.
 */
export const climbsOf = (climbs, pieces) =>
  climbs.flatMap(({ top: [x, z] }) =>
    flightsOf(pieces, x, z, true).map((flight) => flight.standing),
  );

/**
 * The boxes and pieces of a stair besides its plugs. `side` names the side of the footprint where
 * the stair's low wall is, and its opposite the side of the full one.
 */
export function stairOf({ stair }, size, { storey, pieces }) {
  const alongX = stair === 'x';
  const [full, low] = alongX ? ['-z', '+z'] : ['-x', '+x'];
  const across = (alongX ? size.depth : size.width) / 2;
  const flights = flightsOf(pieces, LANDING - MEET, across, alongX);
  const treads = flights.flatMap((flight) => flight.treads);

  // The landing: solid from the foot, as wide as the flights.
  const wide = pieces[FLIGHTS[0]].boxes[0].size.z;
  const run = { centre: (LANDING - MEET) / 2, size: LANDING + MEET };
  const up = { centre: (storey - FOOT) / 2, size: storey + FOOT };
  const landing = {
    stone: 'none',
    centre: alongX
      ? { x: round(run.centre), y: round(up.centre), z: across }
      : { x: across, y: round(up.centre), z: round(run.centre) },
    size: alongX
      ? { x: round(run.size), y: round(up.size), z: wide }
      : { x: wide, y: round(up.size), z: round(run.size) },
  };

  const walls = modulesOf(full, size).flatMap((s) => {
    const y = lowAt(treads, storey, s);
    return [
      moduleAt(full, s, size, fullAt(treads, storey, s)),
      moduleAt(low, s, size, y),
      ...fillUnder(low, s, size, y),
    ];
  });

  // A corner at the high end is two blocks over one another, which meet by 5 cm.
  const corners = cornersOf(size).flatMap(({ low: isLow, piece }) => {
    const high = !isLow && (alongX ? piece.position.x : piece.position.z) < LANDING;
    const raised = (y) => ({ ...piece, position: { ...piece.position, y } });
    return high ? [raised(storey - FOOT + MEET - FULL_TOP), raised(storey)] : [piece];
  });

  return {
    boxes: [landing],
    pieces: [...corners, ...walls, ...flights.map((flight) => flight.standing)],
    /** Where slabs lie: at the landing, and on the lowest floor from the foot of the stair on. */
    slabAt: (x, z) => {
      const s = alongX ? x : z;
      // The landing's slab lies a little under the highest tread, which it reaches into.
      if (s < LANDING) return storey - 0.005;
      const foot = Math.max(...treads.map((tread) => tread.to));
      return s + 1 > foot ? 0 : undefined;
    },
  };
}
