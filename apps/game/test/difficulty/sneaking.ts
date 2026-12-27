// The pace of one who opens from the dark on his way through a dungeon: he sneaks where a foe may be
// near and walks where he knows of none, by what his character knows. A room is cleared once he has
// been through it, the one that he began in from the start, and knows of no foe in it that he has
// not seen lie dead. He sneaks in every other room, and from the door of one on.
import type { Room } from '@mastema/contracts';
import { createAreaAt, type Pace, recall, type Sim } from '@mastema/sim';

import { far } from './scripted';

/** From so near to a doorway, in metres, he sneaks to a room that he has not cleared. */
const AT_A_DOOR = 3;
/** How far a doorway's middle lies above or below him at most on his own floor, in metres. */
const SAME_FLOOR = 2.5;

export interface Sneaking {
  readonly pace: () => Pace;
  /** Called after each tick, for where he has been. */
  readonly seen: () => void;
}

export function createSneaking(
  { areas, doorways }: Pick<Room, 'areas' | 'doorways'>,
  sim: Sim,
): Sneaking {
  const areaAt = createAreaAt(areas);
  const [he] = sim.characters;
  if (!he) throw new Error('Nobody is there to sneak');
  const { position } = he;
  let room = areaAt(position);
  const been = new Set([room]);

  /** Whether he knows of a foe in that room. */
  const hasFoe = (area: number): boolean =>
    sim.characters.some(({ id, stats }) => {
      if (stats.side === he.stats.side) return false;
      const { sense, fell, place } = recall(sim, 0, id);
      return sense !== 'none' && fell === 0 && areaAt(place) === area;
    });
  const isCleared = (area: number): boolean => area >= 0 && been.has(area) && !hasFoe(area);

  return {
    pace: () => {
      if (!isCleared(room)) return 'sneak';
      const atADoor = doorways.some(
        ({ between: [one, other], centre }) =>
          (one === room || other === room) &&
          !isCleared(one === room ? other : one) &&
          far(position, centre) <= AT_A_DOOR &&
          Math.abs(centre.y - position.y) <= SAME_FLOOR,
      );
      return atADoor ? 'sneak' : 'walk';
    },
    seen: () => {
      // In a doorway he is in no room: he is still in the one that he came from.
      const now = areaAt(position);
      if (now === room || now < 0) return;
      been.add(room);
      room = now;
    },
  };
}
