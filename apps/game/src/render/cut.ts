// What of a room is not drawn, or drawn faint, for being in the way of the room that the player is
// in (ADR 0012). It goes by the player's area and feet alone, and only the picture asks: no shadow,
// no light and no rule changes. No engine here, so that tests run it in Node.
import type { Feel, RoomArea } from '@mastema/contracts';
import { type Box, createAreaAt, createNear, type Point } from '@mastema/sim';

import { hiddenPerMetre, type Slopes } from './camera';
import type { Fadeable } from './wall-fade';

/** Where a thing of a room belongs, from when the room is built. */
export interface Placed {
  /** The height of the floor that it stands on, in metres. */
  readonly floor: number;
  /** The place of its area among those of its room, or -1. */
  readonly area: number;
}

/** What is drawn as one and fades as one: a stone box, a piece, a door or what is at a light. */
export interface Thing extends Fadeable, Placed {
  readonly door: boolean;
}

/** Whether a box reaches into a doorway, and past the middle of its height. */
function reachesInto({ centre, size }: Box, doorway: Box): boolean {
  const meets = (axis: 'x' | 'z'): boolean =>
    Math.abs(centre[axis] - doorway.centre[axis]) < (size[axis] + doorway.size[axis]) / 2;
  const middle = doorway.centre.y;
  return (
    meets('x') && meets('z') && centre.y - size.y / 2 <= middle && centre.y + size.y / 2 >= middle
  );
}

/**
 * The things, each door with the walls that it stands in: what may hide somebody and reaches into
 * its doorway past the middle of its height. So neither the floor under it, nor a low wall of a
 * template, nor a wall of the storey above.
 */
export function withWalls(things: readonly Thing[]): Thing[] {
  return things.map((thing) => {
    const [doorway] = thing.boxes;
    if (!thing.door || !doorway) return thing;
    const standsIn = things.flatMap(({ door, mayHide, boxes }, place) =>
      !door && mayHide !== false && boxes.some((box) => reachesInto(box, doorway)) ? [place] : [],
    );
    return { ...thing, standsIn };
  });
}

/** The player: where his feet are, and in which area. */
export interface Feet extends Point {
  readonly area: number;
}

/** The numbers of the feel that the cut goes by. */
export type CutNumbers = Pick<Feel['view'], 'cut' | 'wallFade'>;

/**
 * How far the top of the floor of a thing may be over its lowest point, in metres: a floor of a
 * storey is so thick, and a wall's footing is less deep.
 */
const SUNK = 0.4;
/** A rounding error in the decimals of content is no height. */
const ROUNDING = 1e-9;

/** The box that holds all of these. There is at least one. */
function boundsOf(boxes: readonly Box[]): Box {
  const along = (axis: 'x' | 'y' | 'z'): [centre: number, size: number] => {
    const low = Math.min(...boxes.map(({ centre, size }) => centre[axis] - size[axis] / 2));
    const high = Math.max(...boxes.map(({ centre, size }) => centre[axis] + size[axis] / 2));
    return [(low + high) / 2, high - low];
  };
  const [[x, width], [y, height], [z, depth]] = [along('x'), along('y'), along('z')];
  return { centre: { x, y, z }, size: { x: width, y: height, z: depth } };
}

/**
 * Says where a thing of these boxes belongs, in a room of these areas whose solid boxes are `solid`.
 * Its floor is the highest top of a solid box under its middle that is at most `SUNK` over its
 * lowest point, or that point with none. Its area is the one that holds its middle.
 */
export function createPlacing(
  areas: readonly RoomArea[],
  solid: readonly Box[],
): (boxes: readonly Box[]) => Placed {
  const areaAt = createAreaAt(areas);
  const near = createNear(solid);
  return (boxes) => {
    const { centre, size } = boundsOf(boxes);
    const lowest = centre.y - size.y / 2;
    let floor = -Infinity;
    const count = near.find(centre, centre, 0);
    for (let k = 0; k < count; k++) {
      const box = solid[near.found[k] ?? 0];
      if (!box || !covers(box, centre)) continue;
      const top = box.centre.y + box.size.y / 2;
      if (top <= lowest + SUNK + ROUNDING && top > floor) floor = top;
    }
    return { floor: floor === -Infinity ? lowest : floor, area: areaAt(centre) };
  };
}

/** Whether a box lies over or under a place, its border counted. */
function covers({ centre, size }: Box, { x, z }: Point): boolean {
  return Math.abs(x - centre.x) <= size.x / 2 && Math.abs(z - centre.z) <= size.z / 2;
}

/**
 * Whether the camera hides some of the inside of his area behind this box: its bounds less `inset`
 * on each side. What the box hides is reckoned at the height of his feet.
 */
function inTheWay(
  { centre, size }: Box,
  him: Feet,
  mine: RoomArea,
  slopes: Slopes,
  inset: number,
): boolean {
  const height = centre.y + size.y / 2 - him.y;
  if (height <= 0) return false;
  const insideX = mine.size.x / 2 - inset;
  const insideZ = mine.size.z / 2 - inset;
  if (insideX <= 0 || insideZ <= 0) return false;
  return (
    centre.x - size.x / 2 - slopes.x * height < mine.centre.x + insideX &&
    centre.x + size.x / 2 > mine.centre.x - insideX &&
    centre.z - size.z / 2 - slopes.z * height < mine.centre.z + insideZ &&
    centre.z + size.z / 2 > mine.centre.z - insideZ
  );
}

type Cut = Pick<Thing, 'boxes' | 'floor' | 'area' | 'door'>;

/**
 * The rules for what is of another area than his. One that stands above him is cut while its area is
 * in the way, and any other but a door is faint while a box of its own is.
 */
function ofAnother(
  thing: Cut,
  areas: readonly RoomArea[],
  him: Feet,
  slopes: Slopes,
  numbers: CutNumbers,
): number {
  const mine = areas[him.area];
  const its = areas[thing.area];
  if (!mine || !its) return 1;
  const { above, inset } = numbers.cut;
  if (thing.floor >= him.y + above) return inTheWay(its, him, mine, slopes, inset) ? 0 : 1;
  if (thing.door) return 1;
  for (let b = 0; b < thing.boxes.length; b++) {
    const box = thing.boxes[b];
    if (box && inTheWay(box, him, mine, slopes, inset)) return numbers.wallFade.opacity;
  }
  return 1;
}

/** Whether a box of the thing lies over his place. */
function isOver({ boxes }: Cut, him: Feet): boolean {
  for (let b = 0; b < boxes.length; b++) {
    const box = boxes[b];
    if (box && covers(box, him)) return true;
  }
  return false;
}

/**
 * The share of one thing, once it is known whether something of his area lies over him: then all of
 * his area that stands above him is cut.
 */
function shareOf(
  thing: Cut,
  areas: readonly RoomArea[],
  him: Feet,
  overHim: boolean,
  slopes: Slopes,
  numbers: CutNumbers,
): number {
  if (thing.area !== him.area) return ofAnother(thing, areas, him, slopes, numbers);
  return overHim && thing.floor >= him.y + numbers.cut.above ? 0 : 1;
}

/**
 * The share of each thing that is to be drawn, written into `shares`: 1 for all of it, what the feel
 * leaves of a faded one, or 0 for none. Of his own area, all that stands above him is cut while some
 * of it lies over his place, which it returns. It allocates nothing.
 */
export function cutShares(
  things: readonly Cut[],
  areas: readonly RoomArea[],
  him: Feet,
  slopes: Slopes,
  numbers: CutNumbers,
  shares: Float64Array,
): boolean {
  const floorAbove = him.y + numbers.cut.above;
  let overHim = false;
  for (let i = 0; i < things.length && !overHim; i++) {
    const thing = things[i];
    if (thing && thing.area === him.area && thing.floor >= floorAbove) overHim = isOver(thing, him);
  }
  for (let i = 0; i < things.length; i++) {
    const thing = things[i];
    if (thing) shares[i] = shareOf(thing, areas, him, overHim, slopes, numbers);
  }
  return overHim;
}

/** The cut of a room as of the place of the player's feet that it was asked with last. */
export interface RoomCut {
  /** The share of each thing of the room. It gives the same array every time. */
  (feet: Point): Float64Array;
  /**
   * The share of what is no thing of the room, as of the last call: it goes as a thing in its place
   * would, but cuts nothing with it (loose.ts).
   */
  readonly of: (thing: Cut) => number;
}

/**
 * The cut of a room: asked with the place of the player's feet, it gives the share of each thing.
 * The numbers are read where they are used: the debug panel changes them while the game runs. It
 * allocates nothing after it is made.
 */
export function createCut(
  things: readonly Cut[],
  areas: readonly RoomArea[],
  numbers: CutNumbers,
): RoomCut {
  const shares = new Float64Array(things.length).fill(1);
  const areaAt = createAreaAt(areas);
  const slopes: Slopes = { x: 0, z: 0 };
  const him = { x: 0, y: 0, z: 0, area: -1 };
  let overHim = false;
  const of = (thing: Cut): number => shareOf(thing, areas, him, overHim, slopes, numbers);
  const cut = (feet: Point): Float64Array => {
    him.x = feet.x;
    him.y = feet.y;
    him.z = feet.z;
    him.area = areaAt(feet);
    overHim = cutShares(things, areas, him, hiddenPerMetre(slopes), numbers, shares);
    return shares;
  };
  return Object.assign(cut, { of });
}
