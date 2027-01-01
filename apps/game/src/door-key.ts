// The guard key held at a shut door with a torch in the hand. It has the free hand set the door
// alight (docs/design/combat.md, "Doors"), so the guard that the simulation refuses him for it is
// nothing to tell the player of.
import { burnableOf, handOf, type Sim, type SimEvent } from '@mastema/sim';

import { WOODEN_DOOR } from './duel';

/** Whether this event is the refusal of that key, by what his hand is offered now. */
export function isKeyToADoor(sim: Sim, event: SimEvent): boolean {
  if (event.kind !== 'refused' || event.skill !== 'guard' || event.reason !== 'hands') return false;
  const { work, thing } = handOf(sim, event.character);
  return work === 'ignite' && burnableOf(sim, thing)?.kind === WOODEN_DOOR;
}
