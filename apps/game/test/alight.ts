// Sets alight before its first tick every thing that burns of a run but its doors, or every shut door,
// for the player: the fire of a hand, whose doer a guard who sees it takes for his foe.
import type { Sim } from '@mastema/sim';

import { canCatch, ignite } from '../../../packages/sim/src/burnables';
import type { RunningSim } from '../../../packages/sim/src/sim';

function setAlight(sim: Sim, doors: boolean): void {
  const running = sim as RunningSim;
  const { burnables } = running;
  if (!burnables || sim.tick !== 0)
    throw new Error('Set alight at the start, where there is a thing');
  for (let thing = 0; thing < burnables.stage.length; thing += 1) {
    if ((burnables.doors[thing] ?? -1) >= 0 !== doors || !canCatch(running, thing)) continue;
    ignite(running, thing, 0);
    // As caught on the first tick, at whose end it is lent its light: a thing that caught between
    // two ticks would burn without one.
    burnables.since[thing] = 1;
  }
}

/** Every thing that burns, but the doors. */
export function setAllAlight(sim: Sim): void {
  setAlight(sim, false);
}

/** Every wooden door that is shut. */
export function setDoorsAlight(sim: Sim): void {
  setAlight(sim, true);
}
