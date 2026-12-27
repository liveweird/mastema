import type { RoomBox } from '@mastema/contracts';
import * as pc from 'playcanvas';

import { dithered } from '../render/materials';
import type { Fadeable } from '../render/wall-fade';
import { fadeParts, type Skipping } from './pieces';

/** How much wall or floor one copy of the stone texture covers. */
const METRES_PER_TEXTURE = 2.5;

/** Makes a material of stone of a tint, with the grain of a seed (`render/stone.ts`). */
type Stone = (
  device: pc.GraphicsDevice,
  tint: readonly [number, number, number],
  seed: number,
) => pc.StandardMaterial;

/**
 * Draws the boxes of a room that are drawn as stone, which `stone` makes: it needs a canvas, which
 * a test has not. Gives each as a thing that can be drawn in part:
 * a wall may fade for hiding somebody, and a floor only be cut. A faded one keeps its whole shadow,
 * for the dither is not asked of the shadow.
 */
export function addBoxes(
  app: pc.AppBase,
  boxes: readonly RoomBox[],
  stone: Stone,
  skipping: Skipping,
): Fadeable[] {
  const stones = {
    floor: stone(app.graphicsDevice, [0.82, 0.8, 0.78], 11),
    wall: stone(app.graphicsDevice, [0.74, 0.72, 0.74], 23),
  };
  const drawn: Fadeable[] = [];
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

    const mesh = entity.render?.meshInstances[0];
    if (!mesh) throw new Error('The engine made no box');
    const parts = [{ mesh, surface: { whole: material, dithered: dithered(material) } }];
    drawn.push({
      boxes: [box],
      mayHide: box.stone === 'wall',
      setOpacity: (share) => {
        fadeParts(parts, share, skipping());
      },
    });
  }
  return drawn;
}
