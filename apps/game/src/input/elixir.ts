// Which elixir the key asks for: he carries one, of whichever kind.
import { carriedIn, pickingUp, type Sim } from '@mastema/sim';

import { entry, ITEMS } from '../content';

/**
 * The id of the elixir that he carries, or else of the one that he is just picking up: a press is
 * held back until his hand is free, and by then he has it. `null` for none.
 */
export function elixirOf(sim: Sim, character: number): string | null {
  const next = pickingUp(sim, character);
  const taken = next !== null && entry(ITEMS, next).slot === 'elixir' ? next : null;
  return carriedIn(sim, character, 'elixir') ?? taken;
}
