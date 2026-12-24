import type { Room } from '@mastema/contracts';
import type * as pc from 'playcanvas';

import { PIECES } from '../content';
import type { Duel } from '../duel';
import { boxesOf } from '../world/pieces';
import { addBoxes } from './boxes';
import { buildLights } from './lights';

/**
 * Builds the room with its lights. Returns a function that brings the lights up to the simulated
 * ones, `part` of the way through the last tick, to call before a frame is drawn.
 */
export function buildRoom(app: pc.AppBase, room: Room, duel: Duel): (part: number) => void {
  const boxes = boxesOf(room, PIECES);
  addBoxes(app, boxes);
  return buildLights(app, room, boxes, duel);
}
