import type { Look } from '@mastema/contracts';
import type * as pc from 'playcanvas';

import { HUNTER_CORDS } from './painted-look';
import { createRecurve } from './recurve';

export function createHunterBow(body: pc.Entity, look: Look) {
  return createRecurve(body, look, HUNTER_CORDS, ['quick-shot', 'aimed-shot']);
}
