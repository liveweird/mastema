// What fire does to a wooden door, which is a thing that burns: it stops no light and hides no flame
// while it does, and on the tick on which its fuel ends it is open for good. No other file lets fire
// change a door. docs/design/combat.md says the same in words.
import { letDown } from './combat/hand';
import { flipDoor } from './doors';
import type { RunningSim } from './sim';

/**
 * Writes which doors stop light: a shut one, but not while it burns. Once all that catches or is put
 * out on a tick has.
 */
export function syncDoorFires({ doors, burnables }: RunningSim): void {
  if (!doors || !burnables) return;
  const { things, live, opaque } = doors;
  for (let door = 0; door < things.length; door += 1) {
    const thing = things[door] ?? -1;
    if (thing >= 0) opaque[door] = burnables.stage[thing] === 'burning' ? undefined : live[door];
  }
}

/** Scratch: the doorways whose doors went on this tick. */
const gone: number[] = [];

/**
 * Opens for good each door that is burnt, tells of it and then lets down what those held up, all of
 * them together. After all have moved and every hit and arrow of the tick is dealt, so that nothing
 * gets through a door on the tick on which it goes.
 */
export function burnThrough(sim: RunningSim): void {
  const { doors, burnables, rules, tick } = sim;
  if (!doors || !burnables || !rules) return;
  gone.length = 0;
  for (let door = 0; door < doors.things.length; door += 1) {
    const thing = doors.things[door] ?? -1;
    const doorway = doors.doorways[door];
    if (!doorway || doors.burned[door] === 1 || burnables.stage[thing] !== 'burnt') continue;
    flipDoor(doors, door, tick);
    doors.burned[door] = 1;
    const by = burnables.by[thing] ?? -1;
    sim.events.push({ kind: 'burntThrough', door, thing, by, at: { ...doorway.centre } });
    gone.push(door);
  }
  letDown(sim, rules, gone);
}
