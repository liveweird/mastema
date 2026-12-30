// What of a room is not drawn, or drawn faint, for being in the way of the room that the player is
// in, and what is not drawn for being in a room far from his (ADR 0012). The first goes by his area
// and feet alone, the second also by whom and what he sees. Only the picture asks: no shadow, no
// light and no rule changes. No engine here, so that tests run it in Node.
import type { Feel, RoomArea, RoomDoorway } from '@mastema/contracts';
import {
  type Box,
  createAreaAt,
  createNear,
  type IWorldQuery,
  type Point,
  secondsToTicks,
} from '@mastema/sim';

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
 * How far apart two boxes may be that are taken to meet, in metres: what hangs on stone ends at its
 * face or a little inside it.
 */
const MEETS = 0.02;

/** Whether two boxes meet. */
function meet(a: Box, b: Box): boolean {
  const along = (axis: 'x' | 'y' | 'z'): boolean =>
    Math.abs(a.centre[axis] - b.centre[axis]) <= (a.size[axis] + b.size[axis]) / 2 + MEETS;
  return along('x') && along('y') && along('z');
}

/**
 * The things, each door with the walls that it stands in: what may hide somebody and reaches into
 * its doorway past the middle of its height. So neither the floor under it, nor a low wall of a
 * template, nor a wall of the storey above. And each thing that hangs with all the stone that it
 * meets, whether or not that hides anybody, for it can be cut.
 */
export function withWalls(things: readonly Thing[]): Thing[] {
  return things.map((thing) => {
    const [own] = thing.boxes;
    if (!own || (!thing.door && thing.hung !== true)) return thing;
    const holds = ({ door, hung, mayHide, boxes }: Thing): boolean => {
      if (door || hung === true) return false;
      if (!thing.door) return boxes.some((box) => meet(box, own));
      return mayHide !== false && boxes.some((box) => reachesInto(box, own));
    };
    const standsIn = things.flatMap((other, place) => (holds(other) ? [place] : []));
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

/** What of a doorway says which rooms are far. */
export type Doorway = Pick<RoomDoorway, 'centre' | 'between'>;

/** What he sees as of a tick: it keeps a far room drawn. */
export interface Seen {
  readonly tick: number;
  readonly eyes: Point;
  /** The simulation: only its world knows of the doors. */
  readonly sim: { readonly world: Pick<IWorldQuery, 'lineOfSight'> };
  /** Of whom the first `count` stand for somebody whom he sees, himself among them. */
  readonly people: readonly Point[];
  readonly count: number;
}

/** No chain of doorways leads there. */
const NO_WAY = 255;

/**
 * By `from × count + to`: the fewest doorways from one area to another, breadth first. A room holds
 * at most 64 areas, so a byte holds each.
 */
function hopsBetween(count: number, doorways: readonly Doorway[]): Uint8Array {
  const hops = new Uint8Array(count * count).fill(NO_WAY);
  for (let from = 0; from < count; from++) {
    hops[from * count + from] = 0;
    // It grows as it is walked.
    const reached = [from];
    for (const area of reached) {
      const next = (hops[from * count + area] ?? NO_WAY) + 1;
      for (const { between } of doorways) {
        const [one, other] = between;
        const to = one === area ? other : other === area ? one : -1;
        if (to < 0 || hops[from * count + to] !== NO_WAY) continue;
        hops[from * count + to] = next;
        reached.push(to);
      }
    }
  }
  return hops;
}

/**
 * Which areas are far: `numbers.cut.far` doorways or more from his, with nobody in them whom he sees
 * and no clear line from his eyes to a doorway into them, for `numbers.cut.stays` seconds. Being near
 * is such a reason too, so that the border between two areas does not flap. Without `seen` it goes by
 * the doorways alone. It gives the same array every time: 1 by area for far. It allocates nothing
 * after it is made.
 */
function createFar(
  areas: readonly RoomArea[],
  doorways: readonly Doorway[],
  numbers: CutNumbers,
): (his: number, seen?: Seen) => Uint8Array {
  const count = areas.length;
  const areaAt = createAreaAt(areas);
  const hops = hopsBetween(count, doorways);
  const far = new Uint8Array(count);
  /** By area: the last tick on which it is surely drawn. */
  const until = new Int32Array(count).fill(-1);
  let asked = 0;
  /** He whose area this is has no doorways, or is in none of them: nothing is far from him. */
  const beyond = (his: number, area: number): boolean =>
    doorways.length > 0 && his >= 0 && (hops[his * count + area] ?? 0) >= numbers.cut.far;
  const keep = (area: number, tick: number): void => {
    if (area >= 0) until[area] = tick;
  };
  return (his, seen) => {
    if (!seen) {
      for (let area = 0; area < count; area++) far[area] = beyond(his, area) ? 1 : 0;
      return far;
    }
    const { tick, eyes, sim, people } = seen;
    // The run began anew.
    if (tick < asked) until.fill(-1);
    asked = tick;
    const held = tick + secondsToTicks(numbers.cut.stays);
    for (let area = 0; area < count; area++) if (!beyond(his, area)) keep(area, held);
    for (let p = 0; p < seen.count; p++) {
      const person = people[p];
      if (person) keep(areaAt(person), held);
    }
    for (let d = 0; d < doorways.length; d++) {
      const doorway = doorways[d];
      if (!doorway) continue;
      const one = doorway.between[0];
      const other = doorway.between[1];
      if (!beyond(his, one) && !beyond(his, other)) continue;
      if (!sim.world.lineOfSight(eyes, doorway.centre)) continue;
      keep(one, held);
      keep(other, held);
    }
    for (let area = 0; area < count; area++) far[area] = tick > (until[area] ?? 0) ? 1 : 0;
    return far;
  };
}

/** The place among the doorways of the one that a door is in, or -1 for what is no door. */
function doorwayOfDoor({ door, boxes }: Cut, doorways: readonly Doorway[]): number {
  const centre = boxes[0]?.centre;
  if (!door || !centre) return -1;
  return doorways.findIndex(
    (one) => one.centre.x === centre.x && one.centre.y === centre.y && one.centre.z === centre.z,
  );
}

/** The cut of a room as of the place of the player's feet that it was asked with last. */
export interface RoomCut {
  /**
   * The share of each thing of the room. It gives the same array every time. It also writes `far`,
   * by what he sees, if that is given.
   */
  (feet: Point, seen?: Seen): Float64Array;
  /** By thing: 1 while it is not drawn for being in a far room. The same array every time. */
  readonly far: Uint8Array;
  /**
   * The share of what is no thing of the room, as of the last call: it goes as a thing in its place
   * would, but cuts nothing with it (loose.ts).
   */
  readonly of: (thing: Cut) => number;
  /** Whether what is no thing of the room is in a far room, as of the last call. */
  readonly farOf: (thing: Placed) => boolean;
}

/**
 * The cut of a room: asked with the place of the player's feet, it gives the share of each thing,
 * and by the doorways which of them are far. The numbers are read where they are used: the debug
 * panel changes them while the game runs. It allocates nothing after it is made.
 */
export function createCut(
  things: readonly Cut[],
  areas: readonly RoomArea[],
  doorways: readonly Doorway[],
  numbers: CutNumbers,
): RoomCut {
  const shares = new Float64Array(things.length).fill(1);
  const areaAt = createAreaAt(areas);
  const farAreas = createFar(areas, doorways, numbers);
  let farArea: Uint8Array = new Uint8Array(areas.length);
  const far = new Uint8Array(things.length);
  /**
   * A door stands on the border of two areas, so it is far only while both of them are: the walls
   * that it stands in take it with them (wall-fade.ts).
   */
  const doorwayOf = Int32Array.from(things, (thing) => doorwayOfDoor(thing, doorways));
  const farOf = ({ area }: Placed): boolean => farArea[area] === 1;
  const slopes: Slopes = { x: 0, z: 0 };
  const him = { x: 0, y: 0, z: 0, area: -1 };
  let overHim = false;
  const of = (thing: Cut): number => shareOf(thing, areas, him, overHim, slopes, numbers);
  const cut = (feet: Point, seen?: Seen): Float64Array => {
    him.x = feet.x;
    him.y = feet.y;
    him.z = feet.z;
    him.area = areaAt(feet);
    overHim = cutShares(things, areas, him, hiddenPerMetre(slopes), numbers, shares);
    farArea = farAreas(him.area, seen);
    for (let i = 0; i < things.length; i++) {
      const thing = things[i];
      if (!thing) continue;
      const between = doorways[doorwayOf[i] ?? -1]?.between;
      const gone = between ? farArea[between[0]] === 1 && farArea[between[1]] === 1 : farOf(thing);
      far[i] = gone ? 1 : 0;
    }
    return shares;
  };
  return Object.assign(cut, { of, far, farOf });
}
