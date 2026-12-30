// A dungeon as the game plays it (`?dungeon=<seed>`): the room that the generator makes from the
// seed, with the player of his class and his torch at its mark `start`, before those whom its kind
// puts there, and his way out at the grate by its mark `exit`. To all that takes a room it is one.
// No engine here, so that tests run it in Node.
import type { Room, RoomExit } from '@mastema/contracts';
import { type Dungeon, generate } from '@mastema/dungeon-gen';

import { CLASSES, DEFAULT_CLASS, type PlayerClass } from './classes';
import { CHARACTERS, DUNGEONS, entry, PIECES, TEMPLATES } from './content';
import { boxesOf } from './world/pieces';

/** The kind of dungeon that is opened, as named in content/dungeons/. */
export const KIND = 'catacombs';
/** How far over his feet the torch begins, in metres. The run holds it in his hand from its first tick. */
const HELD = 1.5;
/** Which way he faces at the start, in degrees from +x to +z, until the player turns him. */
const FACING = 180;
/** The piece that closes a way out, as named in content/pieces/. */
const CLOSES = 'well-grate';

/** The box around all of the grate that stands nearest to a mark `exit`. */
function closing(room: Room, mark: RoomExit['centre']): Pick<RoomExit, 'centre' | 'size'> {
  const far = ({ position }: Room['pieces'][number]): number =>
    Math.hypot(position.x - mark.x, position.y - mark.y, position.z - mark.z);
  const [grate] = room.pieces
    .filter(({ piece }) => piece === CLOSES)
    .sort((one, other) => far(one) - far(other));
  if (!grate) throw new Error(`A way out has no ${CLOSES}`);
  const boxes = boxesOf({ ...room, boxes: [], pieces: [grate] }, PIECES);
  const centre = { x: 0, y: 0, z: 0 };
  const size = { x: 0, y: 0, z: 0 };
  for (const axis of ['x', 'y', 'z'] as const) {
    const from = Math.min(...boxes.map((box) => box.centre[axis] - box.size[axis] / 2));
    const to = Math.max(...boxes.map((box) => box.centre[axis] + box.size[axis] / 2));
    centre[axis] = (from + to) / 2;
    size[axis] = to - from;
  }
  return { centre, size };
}

/**
 * The dungeon of a seed, with the player in its room, and its plan. He is the first of its spawns, so
 * that his torch is carried by 0. The places that the plan gives for the others are the generator's,
 * one less than theirs here; those by which the room's finds name their holders, and its webs their
 * lights, are put right.
 */
export function dungeonOf(
  seed: number,
  playerClass: PlayerClass = CLASSES[DEFAULT_CLASS],
): Dungeon {
  const { character, personality } = playerClass;
  const { room, plan } = generate(seed, entry(DUNGEONS, KIND), Object.values(TEMPLATES));
  const start = plan.marks.find(({ mark }) => mark === 'start')?.position;
  if (!start) throw new Error(`The dungeon of seed ${String(seed)} has no start`);
  const spawns: Room['spawns'] = [
    {
      character,
      control: 'player',
      personality,
      position: start,
      facing: FACING,
    },
    ...room.spawns,
  ];
  const torch: Room['lights'][number] = {
    source: 'torch',
    position: { x: start.x, y: start.y + HELD, z: start.z },
    lit: true,
    mount: 'hand',
    towards: null,
    carriedBy: 0,
  };
  const { side } = entry(CHARACTERS, character);
  const exits = plan.marks
    .filter(({ mark }) => mark === 'exit')
    .map(({ position }) => ({ ...closing(room, position), side }));
  const finds = room.finds.map((find) =>
    find.heldBy === null ? find : { ...find, heldBy: find.heldBy + 1 },
  );
  // The torch goes before the other lights.
  const webs = room.webs.map((web) =>
    web.over === 'light' ? { ...web, thing: web.thing + 1 } : web,
  );
  return { plan, room: { ...room, spawns, lights: [torch, ...room.lights], exits, finds, webs } };
}
