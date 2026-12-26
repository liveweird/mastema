// What a character knows of the doors: each as it stood at the start, until it sees otherwise, by the
// rule of sight at its handle. docs/design/senses.md says the same in words.
import type { SimCharacter } from '../characters';
import { believeDoor, handleOf } from '../doors';
import type { RunningSim } from '../sim';
import { seesAt } from './sight';

// Scratch, made once so that a tick allocates nothing.
const handle = { x: 0, y: 0, z: 0 };
const under = { x: 0, y: 0, z: 0 };

/** Lets the observer take each door that it sees to be as it is. */
export function noteDoors(sim: RunningSim, observer: SimCharacter): void {
  const { doors } = sim;
  const takes = doors?.known[observer.id];
  if (!doors || !takes) return;
  const { eyeHeight } = observer.stats;
  for (let door = 0; door < takes.length; door += 1) {
    const doorway = doors.doorways[door];
    if (!doorway || takes[door] === doors.shut[door]) continue;
    handleOf(doorway, observer.position, eyeHeight, handle);
    // The handle is that far above the place, so that the distance is the one over the floor.
    under.x = handle.x;
    under.y = handle.y - eyeHeight;
    under.z = handle.z;
    if (seesAt(sim, observer, under, eyeHeight)) believeDoor(doors, observer.id, door);
  }
}
