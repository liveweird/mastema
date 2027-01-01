// The pools of a run: what a flask spills is a thing that burns, one for each flask that lies or is
// carried, and nowhere until its flask has broken.
import { burnableOf, type Sim } from '@mastema/sim';

import { ITEMS } from './content';

/** The kinds of thing that are spilt: no room stands one. */
export const SPILT: ReadonlySet<string> = new Set(
  Object.values(ITEMS).flatMap((item) => item.throw?.spills ?? []),
);

/** The places of the pools of this run among the things that burn: none in one without a flask. */
export function poolsOf(sim: Sim): readonly number[] {
  const pools: number[] = [];
  for (let thing = 0, one = burnableOf(sim, 0); one; one = burnableOf(sim, ++thing)) {
    if (SPILT.has(one.kind)) pools.push(thing);
  }
  return pools;
}
