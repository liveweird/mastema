import type { Room, RoomBox, RoomLight } from '@mastema/contracts';
import type { Point, SimLight } from '@mastema/sim';
import * as pc from 'playcanvas';
import { copyLight, FLAME_HEIGHT, flameHeight } from '../render/lights';
import { glowMaterial, plainMaterial, stoneMaterial } from '../render/materials';
import { HOLDER, wallBehind } from './wall';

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

/** Where the stick and the rag of a torch end, in metres below its flame. */
const STICK_TOP = 0.28;
const RAG_TOP = 0.18;

/**
 * What holds a torch under its flame: a stand on the floor, or an arm from the wall. It is drawn
 * only: the simulation does not know it, so it casts no shadow either, or the floor would look
 * darker than it counts as.
 */
function addMount(
  app: pc.AppBase,
  flame: Point,
  mount: RoomLight['mount'],
  boxes: readonly RoomBox[],
): void {
  // Nothing yet for a light in a hand or one that hangs from nothing.
  if (mount === 'hand' || mount === 'none') return;
  const iron = plainMaterial(new pc.Color(0.16, 0.14, 0.13), 0.7, 0.4);
  const wood = plainMaterial(new pc.Color(0.3, 0.18, 0.09), 0, 0.2);
  const rag = plainMaterial(new pc.Color(0.22, 0.13, 0.07), 0, 0.1);
  const add = (type: 'box' | 'cylinder', material: pc.StandardMaterial): pc.Entity => {
    const entity = new pc.Entity();
    entity.addComponent('render', { type, material, castShadows: false });
    app.root.addChild(entity);
    return entity;
  };
  const part = (
    type: 'box' | 'cylinder',
    material: pc.StandardMaterial,
    width: number,
    bottom: number,
    top: number,
  ): void => {
    const entity = add(type, material);
    entity.setLocalPosition(flame.x, (bottom + top) / 2, flame.z);
    entity.setLocalScale(width, top - bottom, width);
  };
  if (mount === 'stand') {
    // The floor is at height 0. From the pole up, the parts hang from the flame.
    part('box', iron, 0.5, 0, 0.08);
    part('cylinder', iron, 0.09, 0.08, flame.y - HOLDER.bottom);
  } else {
    const wall = wallBehind(boxes, flame);
    if (!wall) throw new Error('A wall torch needs a wall to hang on');
    const dx = flame.x - wall.x;
    const dz = flame.z - wall.z;
    const arm = add('box', iron);
    arm.setLocalPosition(wall.x + dx / 2, flame.y - HOLDER.bottom, wall.z + dz / 2);
    arm.setLocalScale(0.08, 0.08, Math.hypot(dx, dz));
    arm.setLocalEulerAngles(0, (Math.atan2(dx, dz) * 180) / Math.PI, 0);
  }
  part('cylinder', iron, 0.22, flame.y - HOLDER.bottom, flame.y - HOLDER.top);
  part('cylinder', wood, 0.1, flame.y - HOLDER.top, flame.y - STICK_TOP);
  part('cylinder', rag, 0.17, flame.y - STICK_TOP, flame.y - RAG_TOP);
}

/** The light and its flame. Returns a function that brings both up to the simulated light. */
function addLight(app: pc.AppBase, light: SimLight): (to: SimLight) => void {
  const entity = new pc.Entity();
  entity.addComponent('light', {
    type: 'omni',
    shadowBias: 0.2,
    normalOffsetBias: 0.05,
  });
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
  const follow = (light: SimLight): void => {
    // A carried light moves.
    const { x, y, z } = light.position;
    entity.setLocalPosition(x, y, z);
    copyLight(light, component, colour);
    core.enabled = light.brightness > 0;
    const height = flameHeight(light.brightness);
    core.setLocalScale(0.2, height, 0.2);
    // The foot of the flame stays on the torch.
    core.setLocalPosition(0, (height - FLAME_HEIGHT) / 2, 0);
  };
  follow(light);
  return follow;
}

/**
 * Builds the room, with a torch at each light. `lights` are the simulated lights of the room, in
 * its order. Returns a function that brings the drawn lights up to them, to call before a frame is
 * drawn. It takes them again each time, for a restart brings new ones.
 */
export function buildRoom(
  app: pc.AppBase,
  room: Room,
  lights: readonly SimLight[],
): (lights: readonly SimLight[]) => void {
  // Ambient light is almost zero: beyond the reach of the flame there is darkness.
  app.scene.ambientLight = new pc.Color(0.004, 0.0045, 0.006);
  addBoxes(app, room.boxes);
  const followers = lights.map((light, index) => {
    addMount(app, light.position, room.lights[index]?.mount ?? 'stand', room.boxes);
    return addLight(app, light);
  });
  return (now) => {
    for (let i = 0; i < followers.length; i++) {
      const follow = followers[i];
      const light = now[i];
      if (follow && light) follow(light);
    }
  };
}
