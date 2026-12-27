// A dungeon as the game plays it (`?dungeon=<seed>`): the room that the generator makes from the
// seed, with the Warrior and his torch at its mark `start`, before those whom its kind puts there,
// and his way out at its mark `exit`. To all that takes a room it is one. No engine here, so that
// tests run it in Node.
import type { Room } from '@mastema/contracts';
import { type Dungeon, generate } from '@mastema/dungeon-gen';

import { CHARACTERS, DUNGEONS, entry, TEMPLATES } from './content';

/** The kind of dungeon that is opened, as named in content/dungeons/. */
const KIND = 'catacombs';
/** How far over his feet the torch begins, in metres. The run holds it in his hand from its first tick. */
const HELD = 1.5;
/** Which way he faces at the start, in degrees from +x to +z, until the player turns him. */
const FACING = 180;

/**
 * The dungeon of a seed, with the player in its room, and its plan. He is the first of its spawns, so
 * that his torch is carried by 0. The places that the plan gives for the others are the generator's,
 * one less than theirs here.
 */
export function dungeonOf(seed: number): Dungeon {
  const { room, plan } = generate(seed, entry(DUNGEONS, KIND), Object.values(TEMPLATES));
  const start = plan.marks.find(({ mark }) => mark === 'start')?.position;
  if (!start) throw new Error(`The dungeon of seed ${String(seed)} has no start`);
  const spawns: Room['spawns'] = [
    {
      character: 'warrior',
      control: 'player',
      // Only read when the panel or a test puts a brain in his place.
      personality: 'average-player',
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
  const { side } = entry(CHARACTERS, 'warrior');
  const exits = plan.marks
    .filter(({ mark }) => mark === 'exit')
    .map(({ position }) => ({ position, side }));
  return { plan, room: { ...room, spawns, lights: [torch, ...room.lights], exits } };
}
