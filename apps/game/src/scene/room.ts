import type { Room } from '@mastema/contracts';
import type * as pc from 'playcanvas';

import { createAssets } from '../assets';
import { PIECES } from '../content';
import type { Duel } from '../duel';
import { boxesOf } from '../world/pieces';
import { addBoxes } from './boxes';
import { buildLights } from './lights';
import { buildPieces } from './pieces';
import { addShadowProxies } from './shadow-proxies';

/**
 * Loads and builds the room with its lights. Gives a function that brings the lights up to the
 * simulated ones, `part` of the way through the last tick, to call before a frame is drawn.
 */
export async function buildRoom(
  app: pc.AppBase,
  room: Room,
  duel: Duel,
): Promise<(part: number) => void> {
  const boxes = boxesOf(room, PIECES);
  addBoxes(app, boxes);
  await buildPieces(app, createAssets(app), room);
  addShadowProxies(app, boxes);
  return buildLights(app, room, boxes, duel);
}
