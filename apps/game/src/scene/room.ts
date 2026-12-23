import type { Point, SimLight } from '@mastema/sim';
import * as pc from 'playcanvas';
import { copyLight, FLAME_HEIGHT, flameHeight } from '../render/lights';
import { glowMaterial, plainMaterial, stoneMaterial } from '../render/materials';
import { ROOM_BOXES } from './room-boxes';

/** How much wall or floor one copy of the stone texture covers. */
const METRES_PER_TEXTURE = 2.5;

function addBoxes(app: pc.AppBase): void {
  const stones = {
    floor: stoneMaterial(app.graphicsDevice, [0.82, 0.8, 0.78], 11),
    wall: stoneMaterial(app.graphicsDevice, [0.74, 0.72, 0.74], 23),
  };
  for (const box of ROOM_BOXES) {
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
 * A floor stand that holds the torch under its flame. It is drawn only: the simulation does not
 * know it, so it casts no shadow either, or the floor would look darker than it counts as.
 */
function addStand(app: pc.AppBase, flame: Point): void {
  const iron = plainMaterial(new pc.Color(0.16, 0.14, 0.13), 0.7, 0.4);
  const wood = plainMaterial(new pc.Color(0.3, 0.18, 0.09), 0, 0.2);
  const rag = plainMaterial(new pc.Color(0.22, 0.13, 0.07), 0, 0.1);
  const part = (
    type: 'box' | 'cylinder',
    material: pc.StandardMaterial,
    width: number,
    bottom: number,
    top: number,
  ): void => {
    const entity = new pc.Entity();
    entity.addComponent('render', { type, material, castShadows: false });
    entity.setLocalPosition(flame.x, (bottom + top) / 2, flame.z);
    entity.setLocalScale(width, top - bottom, width);
    app.root.addChild(entity);
  };
  // The floor is at height 0. From the pole up, the parts hang from the flame.
  part('box', iron, 0.5, 0, 0.08);
  part('cylinder', iron, 0.09, 0.08, flame.y - 0.47);
  part('cylinder', iron, 0.22, flame.y - 0.47, flame.y - 0.38);
  part('cylinder', wood, 0.1, flame.y - 0.38, flame.y - 0.28);
  part('cylinder', rag, 0.17, flame.y - 0.28, flame.y - 0.18);
}

/** The light and its flame. Returns a function that brings both up to the simulated light. */
function addLight(app: pc.AppBase, light: SimLight): () => void {
  const entity = new pc.Entity();
  entity.addComponent('light', {
    type: 'omni',
    shadowBias: 0.2,
    normalOffsetBias: 0.05,
    falloffMode: pc.LIGHTFALLOFF_INVERSESQUARED,
  });
  const { x, y, z } = light.position;
  entity.setLocalPosition(x, y, z);
  const component = entity.light;
  if (!component) throw new Error('The light component was not created');

  const core = new pc.Entity();
  core.addComponent('render', {
    type: 'cone',
    material: glowMaterial(new pc.Color(...light.source.colour), 8),
    castShadows: false,
  });
  entity.addChild(core);
  app.root.addChild(entity);

  const colour = new pc.Color();
  const follow = (): void => {
    copyLight(light, component, colour);
    core.enabled = light.brightness > 0;
    const height = flameHeight(light.brightness);
    core.setLocalScale(0.2, height, 0.2);
    // The foot of the flame stays on the torch.
    core.setLocalPosition(0, (height - FLAME_HEIGHT) / 2, 0);
  };
  follow();
  return follow;
}

/**
 * Builds the room with a torch at each light. Returns a function that brings the drawn lights up
 * to the simulated ones, to call before a frame is drawn.
 */
export function buildRoom(app: pc.AppBase, lights: readonly SimLight[]): () => void {
  // Ambient light is almost zero: beyond the reach of the flame there is darkness.
  app.scene.ambientLight = new pc.Color(0.004, 0.0045, 0.006);
  addBoxes(app);
  const followers = lights.map((light) => {
    addStand(app, light.position);
    return addLight(app, light);
  });
  return () => {
    for (const follow of followers) follow();
  };
}
