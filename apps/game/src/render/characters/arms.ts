// What a figure has in its hands. A thing that is for some skills alone hangs on the body until one
// of them is used. What takes both hands puts the other hand's thing on the back, as a torch does.
// Of the weapons of the weapon hand, only the one that he holds is drawn.
// No engine here, so that tests run it in Node.
import type { Only } from '@mastema/contracts';

import type { Posed } from './stance';

/** A thing that is in the hand for some skills alone. */
export interface Taken {
  readonly only: Only;
  /** Hangs it where it is stowed, or takes it in hand. */
  readonly stow: (away: boolean) => void;
}

/** A weapon of the weapon hand: his own, or one that he may change to. */
export interface Swapped {
  /** The item with which it is in the hand, or `null` for his own. */
  readonly wielded: string | null;
  /** Draws it, or leaves it out. */
  readonly show: (shown: boolean) => void;
}

/**
 * Returns a function that arms a figure for what its character is doing. `sling` puts what the other
 * hand holds on the back. It may be asked on every frame and allocates nothing. At the start he
 * holds his own.
 */
export function createArms(
  taken: readonly Taken[],
  sling: ((slung: boolean) => void) | undefined,
  swapped: readonly Swapped[] = [],
): (doing: Pick<Posed, 'skill' | 'torch' | 'wields'>) => void {
  const hold = (wields: string | null): void => {
    for (let i = 0; i < swapped.length; i++) {
      const thing = swapped[i];
      if (thing) thing.show(thing.wielded === wields);
    }
  };
  hold(null);
  return ({ skill, torch, wields }) => {
    let full = torch;
    for (let i = 0; i < taken.length; i++) {
      const thing = taken[i];
      if (!thing) continue;
      const drawn = skill !== null && thing.only.for.includes(skill);
      thing.stow(!drawn);
      if (drawn && thing.only.both) full = true;
    }
    sling?.(full);
    hold(wields);
  };
}
