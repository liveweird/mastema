// Where the camera stands. Nothing about the game is decided here.
import type { Room } from '@mastema/contracts';
import type { Point } from '@mastema/sim';
import type * as pc from 'playcanvas';

/** What the camera looks at, and where it looks from, in a room without a player. */
const TARGET: Point = { x: -0.6, y: 0, z: -0.5 };
const EYE: Point = { x: 12, y: 16, z: 16 };

export interface CameraPlace {
  readonly eye: Point;
  readonly target: Point;
}

/** A room without a player has one fixed view. With a player, the same view is centred on them. */
export function cameraPlace({ spawns }: Room): CameraPlace {
  const player = spawns.find(({ control }) => control === 'player');
  if (!player) return { eye: EYE, target: TARGET };
  const { x, y, z } = player.position;
  return {
    eye: { x: x + EYE.x - TARGET.x, y: y + EYE.y - TARGET.y, z: z + EYE.z - TARGET.z },
    target: { x, y, z },
  };
}

export function placeCamera(camera: pc.Entity, room: Room): void {
  const { eye, target } = cameraPlace(room);
  camera.setLocalPosition(eye.x, eye.y, eye.z);
  camera.lookAt(target.x, target.y, target.z);
}
