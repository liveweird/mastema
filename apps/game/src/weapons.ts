// The weapons of content/items as the picture and the pages ask about them: which of them one can
// change to. What one holds in a run is the simulation's to say (`wieldedOf`).
import type { Item, Wield } from '@mastema/contracts';

import { ITEMS } from './content';

export type Weapon = Item & { readonly wield: Wield };

const WEAPONS = Object.values(ITEMS).filter((item): item is Weapon => item.wield !== null);

/** Those that one with these skills can change to: he has every skill that each of them replaces. */
export function weaponsFor(skills: readonly string[]): readonly Weapon[] {
  return WEAPONS.filter(({ wield }) => wield.skills.every((swap) => skills.includes(swap.for)));
}
