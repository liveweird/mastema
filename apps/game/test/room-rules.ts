// What must hold of a room beyond what its schema says. The content test asks these rules of every
// room of content, and tests/dungeons.test.ts of the rooms that the seeds give. A rule names what
// breaks it, so it holds where it names nothing. Slice 14 of docs/milestones/m4.md brings the other
// rules of a room here in the same form.
import { CLEARANCE, handleOf, type IWorldQuery, type Point, STEP } from '@mastema/sim';
import { FakeWorld } from '@mastema/sim/testing';
import type { Character, Room, RoomBox, RoomDoorway } from '@mastema/contracts';

import { CHARACTERS, COMBAT_RULES, entry, PIECES, BURNABLES } from '../src/content';
import { boxesOf, boxesOfPiece, burnablePiecesOf } from '../src/world/pieces';

/** A box, however it is drawn. */
type Cuboid = Pick<RoomBox, 'centre' | 'size'>;

/** A rounding error in the content's decimals is not a gap. */
export const ROUNDING = 1e-9;

export const top = ({ centre, size }: Cuboid): number => centre.y + size.y / 2;
export const bottom = ({ centre, size }: Cuboid): number => centre.y - size.y / 2;

const AXES = ['x', 'y', 'z'] as const;
type Axis = (typeof AXES)[number];

/** How far two boxes reach into each other along an axis: 0 where they touch, less where apart. */
const overlap = (a: Cuboid, b: Cuboid, axis: Axis): number =>
  (a.size[axis] + b.size[axis]) / 2 - Math.abs(a.centre[axis] - b.centre[axis]);

/** How deep two boxes reach into each other: 0 where they touch, less where they are apart. */
const depth = (a: Cuboid, b: Cuboid): number =>
  Math.min(overlap(a, b, 'x'), overlap(a, b, 'y'), overlap(a, b, 'z'));

/** How far a point on the floor is from the outline of a box seen from above; 0 inside it. */
export function distanceTo({ centre, size }: Cuboid, { x, z }: Point): number {
  const dx = Math.max(0, Math.abs(x - centre.x) - size.x / 2);
  const dz = Math.max(0, Math.abs(z - centre.z) - size.z / 2);
  return Math.sqrt(dx * dx + dz * dz);
}

/** The boxes that do meet, deep enough that nothing slips along the plane between them. */
export const joined = (a: Cuboid, b: Cuboid): boolean => depth(a, b) >= 0.05 - ROUNDING;

/**
 * Whether a third box holds all of the contact of two: what they share, or the gap between them, over
 * the range where they face each other. Along an axis on which they do not meet by 5 cm it has to
 * reach 5 cm past, so that one that only touches the contact does not count.
 */
function covers(third: Cuboid, a: Cuboid, b: Cuboid): boolean {
  return AXES.every((axis) => {
    const low = Math.max(a.centre[axis] - a.size[axis] / 2, b.centre[axis] - b.size[axis] / 2);
    const high = Math.min(a.centre[axis] + a.size[axis] / 2, b.centre[axis] + b.size[axis] / 2);
    const past = overlap(a, b, axis) < 0.05 - ROUNDING ? 0.05 : 0;
    const reach = third.size[axis] / 2;
    return (
      third.centre[axis] - reach <= Math.min(low, high) - past + ROUNDING &&
      third.centre[axis] + reach >= Math.max(low, high) + past - ROUNDING
    );
  });
}

/**
 * Whether two boxes meet by less than 5 cm or stand less than 5 cm apart, and no third of `all`
 * covers where they do: sight and light would slip between them. A third box is looked for only
 * for such a pair, of which there are few.
 */
const loose = (a: Cuboid, b: Cuboid, all: readonly Cuboid[]): boolean =>
  !joined(a, b) &&
  depth(a, b) > -0.05 + ROUNDING &&
  !all.some((third) => third !== a && third !== b && covers(third, a, b));

/** The pairs that are loose, by their places. */
export function loosePairs(boxes: readonly Cuboid[]): string[] {
  return boxes.flatMap((a, i) =>
    boxes
      .slice(i + 1)
      .flatMap((b, j) => (loose(a, b, boxes) ? [`${String(i)} and ${String(i + j + 1)}`] : [])),
  );
}

/**
 * The loose pairs of one box of each list, with a third box to cover them: of either list, unless
 * others are named.
 */
export function loosePairsAcross<B extends Cuboid>(
  first: readonly B[],
  second: readonly B[],
  third: readonly Cuboid[] = [...first, ...second],
): [B, B][] {
  return first.flatMap((a) =>
    second.flatMap((b): [B, B][] => (loose(a, b, third) ? [[a, b]] : [])),
  );
}

/** Every solid box of a room, those of its pieces too. */
export const solid = (room: Room): readonly RoomBox[] => boxesOf(room, PIECES, BURNABLES);

/** `marks` are the places of a room, beside its spawns and lights, where somebody will be put. */
export type RoomRule = (room: Room, marks: readonly Point[]) => readonly string[];

/** The axis along which a doorway is thin: the way from one of its areas to the other. */
const thinAxis = ({ size }: RoomDoorway): 'x' | 'z' => (size.x < size.z ? 'x' : 'z');
const longAxis = (doorway: RoomDoorway): 'x' | 'z' => (thinAxis(doorway) === 'x' ? 'z' : 'x');

/** Its two areas are two of the room, it reaches into both, and they lie on either side of it. */
const joinsTwoAreas: RoomRule = ({ areas, doorways }) =>
  doorways.flatMap((doorway, i) => {
    const [a, b] = doorway.between.map((place) => areas[place]);
    const axis = thinAxis(doorway);
    const side = (area: Cuboid): number => area.centre[axis] - doorway.centre[axis];
    const holds = a && b && depth(a, doorway) > 0 && depth(b, doorway) > 0 && side(a) * side(b) < 0;
    return holds ? [] : [`doorway ${String(i)}`];
  });

const thickerOneWay: RoomRule = ({ doorways }) =>
  doorways.flatMap(({ size }, i) => (size.x === size.z ? [`doorway ${String(i)}`] : []));

/**
 * With every doorway filled its box is loose beside no other, a wall as high as it goes on past
 * each of its ends, and there is a floor under it.
 */
const heldInItsWall: RoomRule = (room) => {
  const boxes = solid(room);
  return room.doorways.flatMap((doorway, i) => {
    const name = `doorway ${String(i)}`;
    const axis = longAxis(doorway);
    const others = [...boxes, ...room.doorways.filter((other) => other !== doorway)];
    const held = boxes.filter((box) => joined(box, doorway));
    /** Whether a wall reaches past the end of the doorway that lies `way` from its middle. */
    const walled = (way: -1 | 1): boolean =>
      held.some(
        (box) =>
          way * (box.centre[axis] - doorway.centre[axis]) + box.size[axis] / 2 >
            doorway.size[axis] / 2 + ROUNDING && top(box) >= top(doorway) - ROUNDING,
      );
    const floored = held.some(
      (box) => top(box) < doorway.centre.y && distanceTo(box, doorway.centre) === 0,
    );
    return [
      // Only a solid box covers where two meet: through another doorway light and sight go.
      ...(loosePairsAcross<Cuboid>([doorway], others, boxes).length > 0
        ? [`${name} meets a box loosely`]
        : []),
      ...(walled(-1) ? [] : [`${name} has no wall at its least ${axis}`]),
      ...(walled(1) ? [] : [`${name} has no wall at its most ${axis}`]),
      ...(floored ? [] : [`${name} has no floor`]),
    ];
  });
};

const areasApart: RoomRule = ({ areas }) =>
  areas.flatMap((a, i) =>
    areas
      .slice(i + 1)
      .flatMap((b, j) =>
        depth(a, b) > ROUNDING ? [`areas ${String(i)} and ${String(i + j + 1)}`] : [],
      ),
  );

const areasReached: RoomRule = ({ areas, doorways }) => {
  const reached = new Set([0]);
  // The set grows while it is read, until nothing new is met.
  for (const here of reached) {
    for (const {
      between: [a, b],
    } of doorways) {
      if (a === here) reached.add(b);
      if (b === here) reached.add(a);
    }
  }
  return areas.flatMap((_, i) => (reached.has(i) ? [] : [`area ${String(i)}`]));
};

/** The brute's radius and a little, in metres. */
const CLEAR_OF_DOORWAYS = 0.6;

const clearOfDoorways: RoomRule = ({ spawns, lights, doorways }, marks) => {
  const places = [
    ...spawns.map(({ position }, i) => [`spawn ${String(i)}`, position] as const),
    // A carried light is at its carrier, and its own place counts for nothing.
    ...lights.flatMap(({ position, carriedBy }, i) =>
      carriedBy === null ? [[`light ${String(i)}`, position] as const] : [],
    ),
    ...marks.map((position, i) => [`mark ${String(i)}`, position] as const),
  ];
  return doorways.flatMap((doorway, i) =>
    places.flatMap(([name, at]) =>
      at.y >= bottom(doorway) &&
      at.y <= top(doorway) &&
      distanceTo(doorway, at) < CLEAR_OF_DOORWAYS - ROUNDING
        ? [`${name} in doorway ${String(i)}`]
        : [],
    ),
  );
};

const noAreasWithoutDoorways: RoomRule = ({ areas, doorways }) =>
  doorways.length === 0 && areas.length > 0 ? [`${String(areas.length)} areas`] : [];

const BODIES = Object.values(CHARACTERS);
/** The body that fits wherever another does, and the one that fits in the fewest places. */
const EXTREMES = [
  BODIES.reduce((a, b) => (b.radius < a.radius ? b : a)),
  BODIES.reduce((a, b) => (b.radius > a.radius ? b : a)),
];
const { reach } = entry(COMBAT_RULES, 'rules').hand;
/** How far apart the places are that are tried before a door, in metres. */
const TRIED = 0.1;

/**
 * Whether a body finds, on one side of a door, a free place on its floor within its hand's reach of
 * the handle, with an open line from its eyes to it.
 */
function worked(
  world: IWorldQuery,
  door: RoomDoorway,
  floor: number,
  way: -1 | 1,
  { radius, height, eyeHeight }: Character,
): boolean {
  const [thin, long] = [thinAxis(door), longAxis(door)];
  const face = door.centre[thin] + way * (door.size[thin] / 2 + CLEARANCE);
  const body = { radius: radius + CLEARANCE, height };
  const hit = { fraction: 0, normalX: 0, normalZ: 0 };
  // Straight before the handle first, and close to it.
  for (let out = body.radius; out <= reach; out += TRIED) {
    for (let step = 0; step * TRIED <= reach; step++) {
      for (const along of step === 0 ? [0] : [step * TRIED, -step * TRIED]) {
        if (Math.sqrt(out * out + along * along) > reach) continue;
        const at = { x: 0, y: floor, z: 0 };
        at[thin] = face + way * out;
        at[long] = door.centre[long] + along;
        const under = world.ground(0, at);
        if (Math.abs(under - floor) > STEP) continue;
        at.y = under;
        if (world.sweep(body, at, at, hit)) continue;
        const handle = { x: 0, y: 0, z: 0 };
        handleOf(door, at, eyeHeight, handle);
        if (world.lineOfSight({ x: at.x, y: at.y + eyeHeight, z: at.z }, handle)) return true;
      }
    }
  }
  return false;
}

const workableFromBothSides: RoomRule = (room) => {
  const doors = [...room.doorways.entries()].filter(([, { door }]) => door !== 'none');
  if (doors.length === 0) return [];
  const walls = solid(room);
  const bare = new FakeWorld(walls);
  // Every door shut, which leaves a body the least room.
  const shut = new FakeWorld([
    ...walls,
    ...doors.map(([, { centre, size }]) => ({ stone: 'none' as const, centre, size })),
  ]);
  return doors.flatMap(([i, door]) => {
    const floor = bare.ground(0, door.centre);
    return EXTREMES.flatMap((body) =>
      ([-1, 1] as const).flatMap((way) =>
        worked(shut, door, floor, way, body)
          ? []
          : [`door ${String(i)} from ${way < 0 ? '-' : '+'}${thinAxis(door)} by the ${body.id}`],
      ),
    );
  });
};

/**
 * No find, treasure or light is where a thing that burns stands: once that has fallen apart, what was
 * in it or on it would be in the air, and the remains lie there.
 */
export const clearOfThings: RoomRule = ({ burnables, finds, treasures, lights }) => {
  const footprints = burnablePiecesOf({ burnables }, BURNABLES).map((standing) =>
    boxesOfPiece(standing, PIECES),
  );
  const places = [
    ...finds.map(({ position }, i) => [`find ${String(i)}`, position] as const),
    ...treasures.map(({ position }, i) => [`treasure ${String(i)}`, position] as const),
    ...lights.flatMap(({ position, carriedBy }, i) =>
      carriedBy === null ? [[`light ${String(i)}`, position] as const] : [],
    ),
  ];
  return footprints.flatMap((boxes, thing) =>
    places.flatMap(([name, at]) =>
      boxes.some((box) => distanceTo(box, at) === 0 && at.y <= top(box) + CLEAR_OVER)
        ? [`${name} in thing ${String(thing)}`]
        : [],
    ),
  );
};
/** How far over a thing one is still in it, in metres. */
const CLEAR_OVER = 0.5;

/** The rules of doorways and areas (slice 15a of docs/milestones/m4-doors.md), by what they say. */
export const DOORWAY_RULES: Readonly<Record<string, RoomRule>> = {
  'every doorway joins two areas of its room': joinsTwoAreas,
  'a doorway is thicker one way than the other': thickerOneWay,
  "a doorway's box overlaps the walls beside it and the floor by 5 cm or more": heldInItsWall,
  'no two areas of a room overlap': areasApart,
  'every area is reached from every other through doorways': areasReached,
  'nobody starts in a doorway, and no light and no mark stands in one': clearOfDoorways,
  'a room without doorways has no areas': noAreasWithoutDoorways,
  'every door can be worked from both sides by every body': workableFromBothSides,
};
