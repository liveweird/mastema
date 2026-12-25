// More figures than a fight holds, for the benchmark (`crowd=`): copies of those who stand against
// the player, round the first of them. No engine and no DOM, so that tests run it in Node.
import type { Room, RoomBox } from '@mastema/contracts';

type Spawn = Room['spawns'][number];

/** Between two places that are tried, and from a place to the nearest other body, in metres. */
const STEP = 1.5;
const APART = 1.2;
/** How near to a box a body may be put, from its middle, in metres. */
const CLEAR = 0.7;
/** How many places are tried on each side of the first, outwards. */
const RINGS = 12;

/** Whether a place lies within a box grown by `margin`, seen from above. */
const under = (x: number, z: number, { centre, size }: RoomBox, margin: number): boolean =>
  Math.abs(x - centre.x) <= size.x / 2 + margin && Math.abs(z - centre.z) <= size.z / 2 + margin;

/** Whether a body can be put here: on the floor, clear of what rises from it and of the others. */
function isFree(
  { x, y, z }: Spawn['position'],
  boxes: readonly RoomBox[],
  spawns: readonly Spawn[],
): boolean {
  let floor = false;
  for (const box of boxes) {
    const top = box.centre.y + box.size.y / 2;
    if (Math.abs(top - y) < 0.01 && under(x, z, box, 0)) floor = true;
    else if (top > y + 0.01 && under(x, z, box, CLEAR)) return false;
  }
  return (
    floor &&
    spawns.every(({ position }) => (position.x - x) ** 2 + (position.z - z) ** 2 >= APART ** 2)
  );
}

/** The places round `from`, the nearest ring first. */
function* around({ x, y, z }: Spawn['position']): Generator<Spawn['position']> {
  for (let ring = 1; ring <= RINGS; ring++) {
    for (let across = -ring; across <= ring; across++) {
      for (let along = -ring; along <= ring; along++) {
        if (Math.max(Math.abs(across), Math.abs(along)) !== ring) continue;
        yield { x: x + across * STEP, y, z: z + along * STEP };
      }
    }
  }
}

/**
 * The room with `figures` in it, the added ones copies of those that a brain moves, each in turn.
 * `boxes` are what is solid in the room. As it is when it has so many already, or nobody to copy.
 * Throws when they do not all find room.
 */
export function crowdOf(room: Room, figures: number, boxes: readonly RoomBox[]): Room {
  const others = room.spawns.filter(({ control }) => control === 'brain');
  const [first] = others;
  if (!first || room.spawns.length >= figures) return room;
  const spawns = [...room.spawns];
  for (const position of around(first.position)) {
    const next = others[(spawns.length - room.spawns.length) % others.length] ?? first;
    if (isFree(position, boxes, spawns)) spawns.push({ ...next, position });
    if (spawns.length === figures) return { ...room, spawns };
  }
  throw new Error(`There is no room for ${String(figures)} figures in '${room.id}'`);
}
