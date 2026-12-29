// What a key asks for goes by the run: the skill that is at its place now, and which elixir or weapon
// he carries.
import type { Item } from '@mastema/contracts';
import { carriedIn, pickingUp, type Sim } from '@mastema/sim';

import { entry, ITEMS } from '../content';
import { keyPlace } from './keys';

/**
 * The id of what he carries of a slot, or else of what he is just picking up: a press is held back
 * until his hand is free, and by then he has it. `null` for none.
 */
export function carriedFor(sim: Sim, character: number, slot: Item['slot']): string | null {
  const next = pickingUp(sim, character);
  const taken = next !== null && entry(ITEMS, next).slot === slot ? next : null;
  return carriedIn(sim, character, slot) ?? taken;
}

/**
 * The id of the skill that the keys ask for at this place (`keyPlace`) as he is now, or `undefined`
 * for none: a weapon puts its skills at the places of his own. It is asked on every frame and
 * allocates nothing.
 */
export function skillAt(sim: Sim, character: number, place: number): string | undefined {
  const skills = sim.characters[character]?.skills ?? [];
  for (let i = 0; i < skills.length; i++) {
    if (keyPlace(i, skills.length) === place) return skills[i]?.id;
  }
  return undefined;
}
