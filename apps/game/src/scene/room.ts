import * as pc from 'playcanvas';
import { glowMaterial, stoneMaterial } from '../render/materials';

type Triple = readonly [number, number, number];

/** A solid block, in metres, with y up. The renderer reads these now and physics will later. */
export interface Box {
  readonly stone: 'floor' | 'wall';
  readonly centre: Triple;
  readonly size: Triple;
}

/** A floor, the two walls far from the camera and one square pillar. */
export const ROOM_BOXES: readonly Box[] = [
  { stone: 'floor', centre: [0, -0.15, 0], size: [13, 0.3, 11] },
  { stone: 'wall', centre: [0, 1.5, -6], size: [13, 3, 1] },
  { stone: 'wall', centre: [-7, 1.5, -0.5], size: [1, 3, 12] },
  { stone: 'wall', centre: [-1.2, 1.5, -1], size: [1.2, 3, 1.2] },
];

const FLAME_POSITION: Triple = [1, 1.7, 0.6];
const FLAME_COLOUR = new pc.Color(1, 0.55, 0.22);

/** How much wall or floor one copy of the stone texture covers. */
const METRES_PER_TEXTURE = 2.5;

function addBoxes(app: pc.AppBase): void {
  const stones = {
    floor: stoneMaterial(app.graphicsDevice, [0.82, 0.8, 0.78], 11),
    wall: stoneMaterial(app.graphicsDevice, [0.74, 0.72, 0.74], 23),
  };
  for (const box of ROOM_BOXES) {
    const [x, y, z] = box.size;
    // The faces seen most: the top of the floor, the long sides of a wall.
    const tiling = box.stone === 'floor' ? new pc.Vec2(x, z) : new pc.Vec2(Math.max(x, z), y);
    tiling.mulScalar(1 / METRES_PER_TEXTURE);
    const material = stones[box.stone].clone();
    material.diffuseMapTiling = tiling;
    material.normalMapTiling = tiling;
    material.update();

    const entity = new pc.Entity();
    entity.addComponent('render', { type: 'box', material, castShadows: true });
    entity.setLocalPosition(...box.centre);
    entity.setLocalScale(x, y, z);
    app.root.addChild(entity);
  }
}

function addFlame(app: pc.AppBase): void {
  const flame = new pc.Entity();
  flame.addComponent('light', {
    type: 'omni',
    color: FLAME_COLOUR,
    intensity: 2,
    range: 8,
    castShadows: true,
    shadowBias: 0.2,
    normalOffsetBias: 0.05,
    falloffMode: pc.LIGHTFALLOFF_INVERSESQUARED,
  });
  flame.setLocalPosition(...FLAME_POSITION);

  const core = new pc.Entity();
  core.addComponent('render', {
    type: 'cone',
    material: glowMaterial(FLAME_COLOUR, 8),
    castShadows: false,
  });
  core.setLocalScale(0.2, 0.42, 0.2);
  flame.addChild(core);
  app.root.addChild(flame);
}

export function buildRoom(app: pc.AppBase): void {
  // Ambient light is almost zero: beyond the reach of the flame there is darkness.
  app.scene.ambientLight = new pc.Color(0.004, 0.0045, 0.006);
  addBoxes(app);
  addFlame(app);
}
