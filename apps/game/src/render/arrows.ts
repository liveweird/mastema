// Which arrows of a fight are drawn, where and which way. An arrow shows only where the player's
// character sees the place (decision 27 of docs/milestones/m3.md), and the simulation says where it
// is: this reads it and never writes. Also the thin shape of an arrow. No engine here, so that tests
// run it in Node.
import { type Arrow, arrowFlame, arrowsIn, type Point, seesPlace, type Sim } from '@mastema/sim';

import type { Duel, Place } from '../duel';
import type { Rise } from '../scene/drawn-stone';
import { yawDegrees } from './characters/layout';
import type { Lying } from './loose';

/** Whether an arrow is out of its quiver and whole. */
export const isLoose = ({ state }: Readonly<Arrow>): boolean =>
  state === 'flight' || state === 'stuck' || state === 'lying';

/** Whether the arrow at this place is lost and still burns: it is drawn for as long. */
const burnsOn = (sim: Sim, { state }: Readonly<Arrow>, place: number): boolean =>
  state === 'broken' && arrowFlame(sim, place) > 0;

/**
 * How the arrow at this place among them is, for the cut (loose.ts): it lies where it has come to
 * rest, stuck, lying or lost and burning, by the underside of its head.
 */
export function arrowLies(sim: Sim, place: number, under: Place): Lying {
  const arrow = arrowsIn(sim)[place];
  if (!arrow) return 'free';
  if (arrow.state !== 'stuck' && arrow.state !== 'lying' && !burnsOn(sim, arrow, place)) {
    return 'free';
  }
  under.x = arrow.position.x;
  under.y = arrow.position.y - HEAD;
  under.z = arrow.position.z;
  return 'lies';
}

/** An arrow that is drawn: where its head is, and how it is turned, in degrees. */
export interface DrawnArrow extends Place {
  /** About the axis to its side: above 0 its head points down. */
  pitch: number;
  /** About the upright: from +z towards +x. */
  yaw: number;
}

/**
 * How an arrow that goes this way is turned, written into `out`. One that lies keeps its way over
 * the floor and lies flat.
 */
function turn({ x, y, z }: Point, lying: boolean, out: DrawnArrow): void {
  out.yaw = yawDegrees(x, z);
  out.pitch = lying ? 0 : (-Math.asin(y) * 180) / Math.PI;
}

/** What is kept of one arrow from one tick to the next. */
interface Kept {
  state: Arrow['state'];
  /** Where it was after the last tick. */
  readonly last: Place;
  /** Where it moved from on that tick. */
  readonly from: Place;
}

function copy(from: Point, to: Place): void {
  to.x = from.x;
  to.y = from.y;
  to.z = from.z;
}

/** Keeps where an arrow moved from on the tick that has just run. */
function follow(arrow: Readonly<Arrow>, kept: Kept): void {
  const { position, way, flown, state } = arrow;
  // One that flies, or has just struck, moved along a straight line. One that lies came to rest at
  // once: it fell, so there is no line to draw it on.
  const moved = state === 'flight' || state === 'stuck';
  if (moved && kept.state === 'flight') copy(kept.last, kept.from);
  else if (moved && kept.state === 'quiver') {
    // It left the bow on this tick, from `flown` back along its way.
    kept.from.x = position.x - way.x * flown;
    kept.from.y = position.y - way.y * flown;
    kept.from.z = position.z - way.z * flown;
  } else copy(position, kept.from);
  copy(position, kept.last);
  kept.state = state;
}

/** Writes into `out` an arrow that is drawn `part` of the way through the last tick, if it is. */
export type ArrowReader = (place: number, part: number, out: DrawnArrow) => boolean;

/**
 * Follows the arrows of the duel, and returns a function that gives the one at a place among them,
 * or says that it is not drawn: it is in a quiver, or broken and dark, or the player's character does
 * not see where it is. Without a player, or once he is dead, every loose one is drawn, as everyone is. One
 * at rest in stone that is only drawn is drawn on top of it.
 */
export function createArrowReader(
  duel: Pick<Duel, 'sim' | 'listen'>,
  player: number | undefined,
  rise: Rise,
): ArrowReader {
  let all: Kept[] = [];
  const start = (sim: Sim): void => {
    all = arrowsIn(sim).map(({ state, position }) => ({
      state,
      last: { x: position.x, y: position.y, z: position.z },
      from: { x: position.x, y: position.y, z: position.z },
    }));
  };
  start(duel.sim);
  duel.listen({
    ticked: (sim) => {
      const arrows = arrowsIn(sim);
      for (let place = 0; place < all.length; place++) {
        const arrow = arrows[place];
        const kept = all[place];
        if (arrow && kept) follow(arrow, kept);
      }
    },
    restarted: start,
  });
  return (place, part, out) => {
    const { sim } = duel;
    const arrow = arrowsIn(sim)[place];
    const kept = all[place];
    if (!arrow || !kept || !(isLoose(arrow) || burnsOn(sim, arrow, place))) return false;
    const rest = 1 - part;
    out.x = kept.from.x * rest + arrow.position.x * part;
    out.y = kept.from.y * rest + arrow.position.y * part;
    out.z = kept.from.z * rest + arrow.position.z * part;
    turn(arrow.way, arrow.state === 'lying', out);
    const everyone = player === undefined || sim.characters[player]?.dead === true;
    // Asked of the place where it is drawn, so that none ever shows where he does not see.
    if (!everyone && !seesPlace(sim, player, out)) return false;
    // After the eyes, which look where it is.
    if (arrow.state !== 'flight') out.y += rise(out, HEAD);
    return true;
  };
}

/**
 * Returns a function that gives so many of a thing, made once and kept until another number is asked
 * for. A fight has all its arrows from the start, so the pool never grows while it runs.
 */
export function createArrowPool<T>(
  make: () => T,
  drop: (one: T) => void,
): (count: number) => readonly T[] {
  let all: T[] = [];
  return (count) => {
    if (count === all.length) return all;
    for (const one of all) drop(one);
    all = Array.from({ length: count }, make);
    return all;
  };
}

/** A flat-faced mesh: three numbers a point and a normal, four bytes a colour, and the corners. */
export interface ArrowGeometry {
  readonly positions: number[];
  readonly normals: number[];
  readonly colours: number[];
  readonly indices: number[];
}

type Corner = readonly [x: number, y: number, z: number];
type Rgb = readonly [r: number, g: number, b: number];

/** Dark wood, dull iron and dirty feathers. */
const WOOD: Rgb = [112, 82, 50];
const IRON: Rgb = [120, 126, 134];
const FEATHER: Rgb = [196, 186, 162];

/**
 * In metres. The head begins at the origin, which is where the simulation has the arrow, and its
 * point goes a little further: into the stone of one that sticks.
 */
const POINT = 0.09;
const TAIL = -0.66;
const SHAFT = 0.022;
const HEAD = 0.05;
const FLETCHING = { from: TAIL, to: -0.46, wide: 0.09 };

/** Adds one flat face, its corners in turn. Its normal is the way that it is to be lit from. */
function face(to: ArrowGeometry, corners: readonly Corner[], normal: Corner, colour: Rgb): void {
  const first = to.positions.length / 3;
  for (const corner of corners) {
    to.positions.push(...corner);
    to.normals.push(...normal);
    to.colours.push(...colour, 255);
  }
  for (let next = 1; next + 1 < corners.length; next++) {
    to.indices.push(first, first + next, first + next + 1);
  }
}

/** The box about the head of an arrow, which its underside is that of. */
export const HEAD_SIZE: Point = { x: 2 * HEAD, y: 2 * HEAD, z: 2 * HEAD };

/** How a bolt is built: the shape of an arrow drawn shorter and thicker. */
const BOLT = { wide: 1.7, long: 0.6 } as const;
const ARROW = { wide: 1, long: 1 } as const;

/** How thick and how long the shape of an ammunition is drawn, as a share of the arrow's. */
export const buildOfArrow = (
  ammunition: string,
): { readonly wide: number; readonly long: number } => (ammunition === 'bolt' ? BOLT : ARROW);

/** The shape of one arrow along +z, its head at the origin. */
export function arrowGeometry(): ArrowGeometry {
  const to: ArrowGeometry = { positions: [], normals: [], colours: [], indices: [] };
  // The four sides of the shaft, and of the head that narrows to its point.
  const sides: readonly (readonly [Corner, Corner, Corner])[] = [
    [
      [1, 1, 0],
      [-1, 1, 0],
      [0, 1, 0],
    ],
    [
      [-1, 1, 0],
      [-1, -1, 0],
      [-1, 0, 0],
    ],
    [
      [-1, -1, 0],
      [1, -1, 0],
      [0, -1, 0],
    ],
    [
      [1, -1, 0],
      [1, 1, 0],
      [1, 0, 0],
    ],
  ];
  for (const [[ax, ay], [bx, by], normal] of sides) {
    face(
      to,
      [
        [ax * SHAFT, ay * SHAFT, TAIL],
        [ax * SHAFT, ay * SHAFT, 0],
        [bx * SHAFT, by * SHAFT, 0],
        [bx * SHAFT, by * SHAFT, TAIL],
      ],
      normal,
      WOOD,
    );
    face(
      to,
      [
        [ax * HEAD, ay * HEAD, 0],
        [0, 0, POINT],
        [bx * HEAD, by * HEAD, 0],
      ],
      normal,
      IRON,
    );
  }
  // Two feathers flat and one upright, all lit from above: the camera looks down on them.
  const { from, to: until, wide } = FLETCHING;
  for (const [x, y] of [
    [1, 0],
    [-1, 0],
    [0, 1],
  ] as const) {
    face(
      to,
      [
        [0, 0, from],
        [x * wide, y * wide, from],
        [x * wide, y * wide, (from + until) / 2],
        [0, 0, until],
      ],
      [0, 1, 0],
      FEATHER,
    );
  }
  return to;
}
