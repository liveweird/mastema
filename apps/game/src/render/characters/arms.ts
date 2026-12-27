// What a figure has in its hands. A thing that is for some skills alone hangs on the body until one
// of them is used. What takes both hands puts the other hand's thing on the back, as a torch does.
// No engine here, so that tests run it in Node.
import type { Only } from '@mastema/contracts';

import type { Posed } from './stance';

/** A thing that is in the hand for some skills alone. */
export interface Taken {
  readonly only: Only;
  /** Hangs it where it is stowed, or takes it in hand. */
  readonly stow: (away: boolean) => void;
}

/**
 * Returns a function that arms a figure for what its character is doing. `sling` puts what the other
 * hand holds on the back. It may be asked on every frame and allocates nothing.
 */
export function createArms(
  taken: readonly Taken[],
  sling: ((slung: boolean) => void) | undefined,
): (doing: Pick<Posed, 'skill' | 'torch'>) => void {
  return ({ skill, torch }) => {
    let full = torch;
    for (let i = 0; i < taken.length; i++) {
      const thing = taken[i];
      if (!thing) continue;
      const drawn = skill !== null && thing.only.for.includes(skill);
      thing.stow(!drawn);
      if (drawn && thing.only.both) full = true;
    }
    sling?.(full);
  };
}
