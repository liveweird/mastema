// What can be said of arrows without the run that they are in.
import type { Ammunition } from '@mastema/contracts';

import type { SimRules } from '../sim';
import type { Point } from '../world-query';
import type { Arrow } from '.';

/** The ammunition of this id. It throws when there is none. */
export function ammunitionOf(rules: SimRules, id: string): Ammunition {
  const found = rules.ammunition[id];
  if (!found) throw new Error(`There is no ammunition '${id}'`);
  return found;
}

/** Whether an arrow can be picked up. */
export const atRest = ({ state }: Readonly<Arrow>): boolean =>
  state === 'stuck' || state === 'lying';

/** Whether `a` is nearer to `from` than `b`, on the floor. Two as near go by where they are. */
export function isNearer(from: Point, a: Point, b: Point): boolean {
  const far = ({ x, z }: Point): number =>
    (x - from.x) * (x - from.x) + (z - from.z) * (z - from.z);
  return (far(a) - far(b) || a.x - b.x || a.z - b.z || a.y - b.y) < 0;
}
