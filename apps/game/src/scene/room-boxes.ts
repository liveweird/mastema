// The blocks of the hard-coded room: the renderer draws them and physics blocks sight with them.
// No engine here, so that tests in Node can read them.
import type { Box } from '@mastema/sim';

export interface RoomBox extends Box {
  readonly stone: 'floor' | 'wall';
}

/**
 * A floor, the two walls far from the camera and one square pillar.
 *
 * Blocks that meet must overlap, here by 0.1 m. Where two blocks only touch, sight and light slip
 * along the plane between them: under a wall, or through a wall made of two blocks.
 */
export const ROOM_BOXES: readonly RoomBox[] = [
  { stone: 'floor', centre: { x: -0.05, y: -0.15, z: -0.05 }, size: { x: 13.1, y: 0.3, z: 11.1 } },
  { stone: 'wall', centre: { x: -0.05, y: 1.45, z: -6 }, size: { x: 13.1, y: 3.1, z: 1 } },
  { stone: 'wall', centre: { x: -7, y: 1.45, z: -0.5 }, size: { x: 1, y: 3.1, z: 12 } },
  { stone: 'wall', centre: { x: -1.2, y: 1.45, z: -1 }, size: { x: 1.2, y: 3.1, z: 1.2 } },
];
