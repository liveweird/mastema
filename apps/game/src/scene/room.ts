import type { Feel, Room } from '@mastema/contracts';
import type * as pc from 'playcanvas';

import { createAssets } from '../assets';
import { PIECES } from '../content';
import type { Duel } from '../duel';
import type { Fadeable } from '../render/wall-fade';
import { boxesOf } from '../world/pieces';
import { addBoxes } from './boxes';
import { buildDoors, type DoorView } from './doors';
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
  /** The doors. Call `follow` as `followLights`. */
  readonly doors: DoorView;
}

/** Loads and builds the room with its lights. */
export async function buildRoom(
  app: pc.AppBase,
  room: Room,
  duel: Duel,
  options: LightOptions & { readonly door: Feel['door'] },
): Promise<BuiltRoom> {
  const boxes = boxesOf(room, PIECES);
  const stone = addBoxes(app, boxes);
  const assets = createAssets(app);
  const pieces = await buildPieces(app, assets, room);
  addShadowProxies(app, boxes);
  // After the layers of the proxies, one of which a shut door casts from.
  const doors = await buildDoors(app, assets, duel, room.doorways, options.door);
  return {
    followLights: buildLights(app, room, boxes, duel, options),
    walls: [...stone, ...fadeable(room, pieces), ...doors.walls],
    doors,
  };
}
