// The pools of a run: what a flask spills is a thing that burns, one for each flask that lies or is
// carried, and nowhere until its flask has broken.
import { type BurnableState, burnableOf, type Sim } from '@mastema/sim';

import { BURNABLES, entry, ITEMS, LIGHT_SOURCES } from './content';

/** The kinds of thing that are spilt: no room stands one. */
export const SPILT: ReadonlySet<string> = new Set(
  Object.values(ITEMS).flatMap((item) => item.throw?.spills ?? []),
);

/**
 * How far from its middle a thing of this kind scorches as it burns, in metres: a pool is as wide as
 * it burns. 0 for a fire that burns nobody.
 */
export function burnRadiusOf(kind: string): number {
  return entry(LIGHT_SOURCES, entry(BURNABLES, kind).light.source).burns?.radius ?? 0;
}

/** The places of the pools of this run among the things that burn: none in one without a flask. */
export function poolsOf(sim: Sim): readonly number[] {
  const pools: number[] = [];
  for (let thing = 0, one = burnableOf(sim, 0); one; one = burnableOf(sim, ++thing)) {
    if (SPILT.has(one.kind)) pools.push(thing);
  }
  return pools;
}

/**
 * The place among the things that burn of the `place`th pool of this run, or -1. It makes nothing,
 * for the picture may ask on every frame: `into` is what each thing is read into.
 */
export function poolAt(sim: Sim, place: number, into: BurnableState): number {
  let pools = 0;
  for (let thing = 0; burnableOf(sim, thing, into); thing++) {
    if (!SPILT.has(into.kind)) continue;
    if (pools === place) return thing;
    pools++;
  }
  return -1;
}
