import type { Room } from '@mastema/contracts';
import type * as pc from 'playcanvas';

import { createAssets } from '../assets';
import { PIECES } from '../content';
import type { Duel } from '../duel';
import type { Fadeable } from '../render/wall-fade';
import { boxesOf } from '../world/pieces';
import { addBoxes } from './boxes';
import { buildLights, type LightOptions } from './lights';
import { buildPieces, fadeable } from './pieces';
import { addShadowProxies } from './shadow-proxies';

export interface BuiltRoom {
  /**
   * Brings the lights up to the simulated ones, `part` of the way through the last tick. Call it
   * before a frame is drawn.
   */
  readonly followLights: (part: number) => void;
  /** What of the room may fade when it hides somebody. */
  readonly walls: readonly Fadeable[];
}

/** Loads and builds the room with its lights. */
export async function buildRoom(
  app: pc.AppBase,
  room: Room,
  duel: Duel,
  options: LightOptions,
): Promise<BuiltRoom> {
  const boxes = boxesOf(room, PIECES);
  const stone = addBoxes(app, boxes);
  const pieces = await buildPieces(app, createAssets(app), room);
  addShadowProxies(app, boxes);
  return {
    followLights: buildLights(app, room, boxes, duel, options),
    walls: [...stone, ...fadeable(room, pieces)],
  };
}
