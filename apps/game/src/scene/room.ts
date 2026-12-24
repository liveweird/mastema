import type { Room, RoomBox } from '@mastema/contracts';
import * as pc from 'playcanvas';

import type { Duel } from '../duel';
import { stoneMaterial } from '../render/materials';
import { buildLights } from './lights';

/** How much wall or floor one copy of the stone texture covers. */
const METRES_PER_TEXTURE = 2.5;

function addBoxes(app: pc.AppBase, boxes: readonly RoomBox[]): void {
  const stones = {
    floor: stoneMaterial(app.graphicsDevice, [0.82, 0.8, 0.78], 11),
    wall: stoneMaterial(app.graphicsDevice, [0.74, 0.72, 0.74], 23),
  };
  for (const box of boxes) {
    const { x, y, z } = box.size;
    // The faces seen most: the top of the floor, the long sides of a wall.
    const tiling = box.stone === 'floor' ? new pc.Vec2(x, z) : new pc.Vec2(Math.max(x, z), y);
    tiling.mulScalar(1 / METRES_PER_TEXTURE);
    const material = stones[box.stone].clone();
    material.diffuseMapTiling = tiling;
    material.normalMapTiling = tiling;
    material.update();

    const entity = new pc.Entity();
    entity.addComponent('render', { type: 'box', material, castShadows: true });
    entity.setLocalPosition(box.centre.x, box.centre.y, box.centre.z);
    entity.setLocalScale(x, y, z);
    app.root.addChild(entity);
  }
}

/**
 * Builds the room with its lights. Returns a function that brings the lights up to the simulated
 * ones, `part` of the way through the last tick, to call before a frame is drawn.
 */
export function buildRoom(app: pc.AppBase, room: Room, duel: Duel): (part: number) => void {
  // Ambient light is almost zero: beyond the reach of the flame there is darkness.
  app.scene.ambientLight = new pc.Color(0.004, 0.0045, 0.006);
  addBoxes(app, room.boxes);
  return buildLights(app, room, duel);
}
