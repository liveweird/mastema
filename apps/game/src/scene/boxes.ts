import type { RoomBox } from '@mastema/contracts';
import * as pc from 'playcanvas';

import { stoneMaterial } from '../render/materials';

/** How much wall or floor one copy of the stone texture covers. */
const METRES_PER_TEXTURE = 2.5;

/** Draws the boxes of a room that are drawn as stone. */
export function addBoxes(app: pc.AppBase, boxes: readonly RoomBox[]): void {
  const stones = {
    floor: stoneMaterial(app.graphicsDevice, [0.82, 0.8, 0.78], 11),
    wall: stoneMaterial(app.graphicsDevice, [0.74, 0.72, 0.74], 23),
  };
  for (const box of boxes) {
    if (box.stone === 'none') continue;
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
